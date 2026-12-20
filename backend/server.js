const crypto = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { promisify } = require('node:util')
const express = require('express')

const scrypt = promisify(crypto.scrypt)
const app = express()
const port = Number(process.env.PORT) || 5000
const databasePath = process.env.DB_FILE || path.join(__dirname, 'db.json')
const sessionLifetimeMs = 24 * 60 * 60 * 1000
const transactionCategories = new Set(['Grocery', 'Shopping', 'Food', 'Travel', 'Other'])
const defaultOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173']
const allowedOrigins = new Set(
  (process.env.CORS_ORIGINS || defaultOrigins.join(','))
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean),
)
class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function normalizeEmail(email) {
  return email.trim().toLowerCase()
}

function hashInvitationCode(code) {
  return crypto.createHash('sha256').update(code).digest('hex')
}

function isValidBankAdminInvitation(code) {
  const configuredCode = process.env.BANK_ADMIN_INVITATION_CODE
  if (
    typeof configuredCode !== 'string'
    || Buffer.byteLength(configuredCode, 'utf8') < 32
    || !code
  ) return false

  const configuredHash = Buffer.from(hashInvitationCode(configuredCode), 'hex')
  const suppliedHash = Buffer.from(hashInvitationCode(code), 'hex')
  return crypto.timingSafeEqual(configuredHash, suppliedHash)
}

function validatedSignupDetails(body, requirePasswordConfirmation = false) {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const email = typeof body.email === 'string' ? normalizeEmail(body.email) : ''
  const mobile = typeof body.mobile === 'string' ? body.mobile : ''
  const password = typeof body.password === 'string' ? body.password : ''

  if (name.length < 3 || name.length > 100) {
    throw new HttpError(400, 'Name must be between 3 and 100 characters.')
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.')
  }
  if (!/^\d{10}$/.test(mobile)) {
    throw new HttpError(400, 'Mobile number must contain exactly 10 digits.')
  }
  if (password.length < 8 || password.length > 128) {
    throw new HttpError(400, 'Password must be between 8 and 128 characters.')
  }
  if (
    requirePasswordConfirmation
    && (typeof body.confirmPassword !== 'string' || body.confirmPassword !== password)
  ) {
    throw new HttpError(400, 'Passwords do not match.')
  }

  return { name, email, mobile, password }
}

function roleFor(user) {
  return user.role === 'bankAdmin' ? 'bankAdmin' : 'customer'
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    mobile: user.mobile,
    role: roleFor(user),
    createdAt: user.createdAt,
  }
}

function validateStore(store) {
  if (
    !store
    || !Array.isArray(store.users)
    || !Array.isArray(store.sessions)
    || !Array.isArray(store.transactions)
  ) {
    throw new Error('Database file has an invalid structure.')
  }
  return store
}

async function loadStore() {
  const contents = await fs.readFile(databasePath, 'utf8')
  return validateStore(JSON.parse(contents))
}

let writeQueue = Promise.resolve()

async function readStore() {
  await writeQueue
  return loadStore()
}

function updateStore(update) {
  const operation = writeQueue.then(async () => {
    const store = await loadStore()
    const result = await update(store)
    const temporaryPath = `${databasePath}.${process.pid}.${crypto.randomUUID()}.tmp`
    try {
      await fs.writeFile(temporaryPath, `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 })
      await fs.rename(temporaryPath, databasePath)
    } catch (error) {
      await fs.rm(temporaryPath, { force: true })
      throw error
    }
    return result
  })
  writeQueue = operation.catch(() => undefined)
  return operation
}

async function hashPassword(password, salt = crypto.randomBytes(16)) {
  const hash = await scrypt(password, salt, 64)
  return `${salt.toString('hex')}:${hash.toString('hex')}`
}

async function verifyPassword(password, storedHash) {
  const [saltHex, hashHex] = storedHash.split(':')
  const salt = Buffer.from(saltHex, 'hex')
  const expectedHash = Buffer.from(hashHex, 'hex')
  if (salt.length !== 16 || expectedHash.length !== 64) return false
  const actualHash = await scrypt(password, salt, expectedHash.length)
  return crypto.timingSafeEqual(expectedHash, actualHash)
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next)
}

function requireAuth(req, res, next) {
  asyncRoute(async (request, response, continueRequest) => {
    const authorization = request.get('authorization') || ''
    const match = authorization.match(/^Bearer ([A-Za-z0-9_-]+)$/)
    if (!match) {
      response.status(401).json({ error: 'Authentication required.' })
      return
    }

    const tokenDigest = hashToken(match[1])
    const store = await readStore()
    const session = store.sessions.find(item => item.tokenHash === tokenDigest)
    if (!session || Date.parse(session.expiresAt) <= Date.now()) {
      response.status(401).json({ error: 'Session is invalid or expired.' })
      return
    }

    const user = store.users.find(item => item.id === session.userId)
    if (!user) {
      response.status(401).json({ error: 'Session is invalid or expired.' })
      return
    }

    request.authUser = { ...publicUser(user), email: user.email }
    continueRequest()
  })(req, res, next)
}

function requireBankAdmin(req, res, next) {
  if (req.authUser.role !== 'bankAdmin') {
    res.status(403).json({ error: 'Bank administrator access required.' })
    return
  }
  next()
}

app.disable('x-powered-by')
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff')
  res.set('Cache-Control', 'no-store')

  const origin = req.get('origin')
  if (origin && !allowedOrigins.has(origin)) {
    res.status(403).json({ error: 'Origin is not allowed.' })
    return
  }
  if (origin) {
    res.set('Access-Control-Allow-Origin', origin)
    res.vary('Origin')
  }
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type')
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')

  if (req.method === 'OPTIONS') {
    res.sendStatus(204)
    return
  }
  next()
})
app.use(express.json({ limit: '16kb' }))
app.use((req, res, next) => {
  if (req.body === undefined) req.body = {}
  next()
})

app.post('/api/auth/signup', asyncRoute(async (req, res) => {
  const { name, email, mobile, password } = validatedSignupDetails(req.body)

  const user = {
    id: crypto.randomUUID(),
    name,
    email,
    mobile,
    passwordHash: await hashPassword(password),
    role: 'customer',
    createdAt: new Date().toISOString(),
  }
  const token = crypto.randomBytes(32).toString('base64url')
  const session = {
    id: crypto.randomUUID(),
    userId: user.id,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + sessionLifetimeMs).toISOString(),
  }

  await updateStore(store => {
    if (store.users.some(existing => existing.email === email)) {
      throw new HttpError(409, 'An account with this email already exists.')
    }
    store.users.push(user)
    store.sessions = store.sessions.filter(existing => Date.parse(existing.expiresAt) > Date.now())
    store.sessions.push(session)
  })

  res.status(201).json({ user: publicUser(user), token })
}))

app.post('/api/auth/bank-admin/signup', asyncRoute(async (req, res) => {
  const { name, email, mobile, password } = validatedSignupDetails(req.body, true)
  const invitationCode = typeof req.body.invitationCode === 'string' ? req.body.invitationCode : ''
  if (!isValidBankAdminInvitation(invitationCode)) {
    throw new HttpError(403, 'A valid bank administrator invitation is required.')
  }

  const invitationHash = hashInvitationCode(invitationCode)
  const passwordHash = await hashPassword(password)
  const newUser = {
    id: crypto.randomUUID(),
    name,
    email,
    mobile,
    passwordHash,
    role: 'bankAdmin',
    bankAdminInvitationHash: invitationHash,
    createdAt: new Date().toISOString(),
  }

  await updateStore(async store => {
    if (store.users.some(existing => existing.bankAdminInvitationHash === invitationHash)) {
      throw new HttpError(409, 'This bank administrator invitation has already been used.')
    }

    const existingUser = store.users.find(existing => existing.email === email)
    if (existingUser) {
      if (
        typeof existingUser.passwordHash !== 'string'
        || !(await verifyPassword(password, existingUser.passwordHash))
      ) {
        throw new HttpError(401, 'Invalid email or password.')
      }
      existingUser.name = name
      existingUser.mobile = mobile
      existingUser.role = 'bankAdmin'
      existingUser.bankAdminInvitationHash = invitationHash
      return
    }

    store.users.push(newUser)
  })

  res.status(201).json({ message: 'Bank administrator account created. Sign in to continue.' })
}))

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const email = typeof req.body.email === 'string' ? normalizeEmail(req.body.email) : ''
  const password = typeof req.body.password === 'string' ? req.body.password : ''
  if (!email || !password) throw new HttpError(400, 'Email and password are required.')

  const store = await readStore()
  const user = store.users.find(existing => existing.email === email)
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new HttpError(401, 'Invalid email or password.')
  }

  const token = crypto.randomBytes(32).toString('base64url')
  const session = {
    id: crypto.randomUUID(),
    userId: user.id,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + sessionLifetimeMs).toISOString(),
  }
  await updateStore(currentStore => {
    currentStore.sessions = currentStore.sessions.filter(existing => Date.parse(existing.expiresAt) > Date.now())
    currentStore.sessions.push(session)
  })

  res.json({ user: publicUser(user), token })
}))

app.post('/api/transactions/create', requireAuth, asyncRoute(async (req, res) => {
  const merchant = typeof req.body.merchant === 'string' ? req.body.merchant.trim() : ''
  const amount = req.body.amount
  if (!merchant || merchant.length > 120) {
    throw new HttpError(400, 'Merchant name is required and must be 120 characters or fewer.')
  }
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
    throw new HttpError(400, 'Amount must be a positive number within the supported limit.')
  }

  const now = new Date()
  const roundedAmount = Math.round(amount * 100) / 100
  const result = await updateStore(store => {
    const merchantKey = merchant.toLowerCase()
    const isNewMerchant = !store.transactions.some(transaction => (
      transaction.userId === req.authUser.id
      && transaction.merchant.toLowerCase() === merchantKey
    ))
    const hour = now.getHours()
    const isNightTime = hour >= 22 || hour < 6
    const riskScore = Math.min(
      100,
      (roundedAmount > 2000 ? 50 : 10)
      + (isNewMerchant ? 25 : 0)
      + (isNightTime ? 25 : 0),
    )
    const transaction = {
      id: crypto.randomUUID(),
      userId: req.authUser.id,
      merchant,
      amount: roundedAmount,
      isNewMerchant,
      isNightTime,
      riskScore,
      riskLevel: riskScore >= 70 ? 'HIGH' : riskScore >= 40 ? 'MEDIUM' : 'LOW',
      status: 'PENDING',
      createdAt: now.toISOString(),
    }
    store.transactions.push(transaction)
    return transaction
  })

  res.status(201).json({ transaction: result })
}))

app.post('/api/transactions/confirm', requireAuth, asyncRoute(async (req, res) => {
  const transactionId = typeof req.body.transactionId === 'string' ? req.body.transactionId : ''
  const response = typeof req.body.response === 'string' ? req.body.response.toLowerCase() : ''
  const category = typeof req.body.category === 'string' ? req.body.category : ''
  if (
    !transactionId
    || !['yes', 'no'].includes(response)
    || (category && (!transactionCategories.has(category) || response !== 'yes'))
  ) {
    throw new HttpError(400, 'Provide a transactionId and a response of yes or no.')
  }

  const transaction = await updateStore(store => {
    const ownedTransaction = store.transactions.find(item => (
      item.id === transactionId && item.userId === req.authUser.id
    ))
    if (!ownedTransaction) throw new HttpError(404, 'Transaction not found.')
    if (ownedTransaction.status !== 'PENDING') {
      if (ownedTransaction.status === 'CONFIRMED' && response === 'yes' && category) {
        ownedTransaction.category = category
        return ownedTransaction
      }
      throw new HttpError(409, 'This transaction has already been confirmed.')
    }
    ownedTransaction.status = response === 'yes' ? 'CONFIRMED' : 'FRAUD'
    if (category) ownedTransaction.category = category
    ownedTransaction.confirmedAt = new Date().toISOString()
    return ownedTransaction
  })

  res.json({ transaction })
}))

app.get('/api/transactions/:userId', requireAuth, asyncRoute(async (req, res) => {
  if (req.params.userId !== req.authUser.id) {
    throw new HttpError(403, 'You can only view your own transactions.')
  }
  const store = await readStore()
  const transactions = store.transactions
    .filter(transaction => transaction.userId === req.authUser.id)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
  res.json({ transactions })
}))

app.get('/api/bank/dashboard', requireAuth, requireBankAdmin, asyncRoute(async (req, res) => {
  const store = await readStore()
  const today = new Date().toISOString().slice(0, 10)
  const customers = store.users.filter(user => roleFor(user) === 'customer')
  const transactionsToday = store.transactions.filter(transaction => transaction.createdAt.slice(0, 10) === today)
  const fraudTransactions = store.transactions.filter(transaction => transaction.status === 'FRAUD')

  res.json({
    totalCustomers: customers.length,
    totalTransactionsToday: transactionsToday.length,
    fraudAlerts: fraudTransactions.length,
    totalFraudBlocked: fraudTransactions.reduce((sum, transaction) => sum + transaction.amount, 0),
  })
}))

app.use((req, res) => {
  res.status(404).json({ error: 'Route not found.' })
})

app.use((error, req, res, next) => {
  if (res.headersSent) {
    next(error)
    return
  }
  const status = Number.isInteger(error.status) ? error.status : 500
  if (status >= 500) console.error('API request failed:', error)
  const message = status >= 500 ? 'Internal server error.' : error.message
  res.status(status).json({ error: message })
})

if (require.main === module) {
  app.listen(port, () => {
    console.log(`TransactIQ API listening on port ${port}`)
  })
}

module.exports = { app }
