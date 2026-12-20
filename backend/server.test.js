const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { once } = require('node:events')
const { after, before, test } = require('node:test')

let temporaryDirectory
let appServer
let baseUrl
let previousDbFile
let previousInvitationCode

before(async () => {
  temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'transactiq-api-'))
  const databasePath = path.join(temporaryDirectory, 'db.json')
  previousDbFile = process.env.DB_FILE
  previousInvitationCode = process.env.BANK_ADMIN_INVITATION_CODE
  process.env.DB_FILE = databasePath
  process.env.BANK_ADMIN_INVITATION_CODE = 'test-only-bank-admin-invitation-code'
  await fs.writeFile(databasePath, JSON.stringify({ users: [], sessions: [], transactions: [] }))
  const { app } = require('./server')
  appServer = app.listen(0, '127.0.0.1')
  await once(appServer, 'listening')
  baseUrl = `http://127.0.0.1:${appServer.address().port}`
})

after(async () => {
  if (appServer?.listening) {
    await new Promise((resolve, reject) => {
      appServer.close(error => error ? reject(error) : resolve())
    })
  }
  if (temporaryDirectory) {
    await fs.rm(temporaryDirectory, { recursive: true, force: true })
  }
  if (previousDbFile === undefined) delete process.env.DB_FILE
  else process.env.DB_FILE = previousDbFile
  if (previousInvitationCode === undefined) delete process.env.BANK_ADMIN_INVITATION_CODE
  else process.env.BANK_ADMIN_INVITATION_CODE = previousInvitationCode
})

async function request(endpoint, { method = 'GET', token, body } = {}) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body) headers['Content-Type'] = 'application/json'
  const response = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: response.status, body: await response.json() }
}

test('auth, ownership, transaction confirmation, and bank counts', async () => {
  const invalidInvitationSignup = await request('/api/auth/bank-admin/signup', {
    method: 'POST',
    body: {
      name: 'Bank Administrator',
      email: 'bank.admin@example.test',
      mobile: '0987654321',
      password: 'another-secure-password',
      confirmPassword: 'another-secure-password',
      invitationCode: 'not-the-invitation',
    },
  })
  assert.equal(invalidInvitationSignup.status, 403)

  const mismatchedPasswordSignup = await request('/api/auth/bank-admin/signup', {
    method: 'POST',
    body: {
      name: 'Bank Administrator',
      email: 'bank.admin@example.test',
      mobile: '0987654321',
      password: 'another-secure-password',
      confirmPassword: 'a-different-password',
      invitationCode: 'test-only-bank-admin-invitation-code',
    },
  })
  assert.equal(mismatchedPasswordSignup.status, 400)

  const bankSignup = await request('/api/auth/bank-admin/signup', {
    method: 'POST',
    body: {
      name: 'Bank Administrator',
      email: 'bank.admin@example.test',
      mobile: '0987654321',
      password: 'another-secure-password',
      confirmPassword: 'another-secure-password',
      invitationCode: 'test-only-bank-admin-invitation-code',
    },
  })
  assert.equal(bankSignup.status, 201)
  assert.match(bankSignup.body.message, /sign in/i)

  const reusedInvitationSignup = await request('/api/auth/bank-admin/signup', {
    method: 'POST',
    body: {
      name: 'Another Administrator',
      email: 'another.admin@example.test',
      mobile: '0987654322',
      password: 'another-secure-password',
      confirmPassword: 'another-secure-password',
      invitationCode: 'test-only-bank-admin-invitation-code',
    },
  })
  assert.equal(reusedInvitationSignup.status, 409)

  const bankLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'bank.admin@example.test', password: 'another-secure-password' },
  })
  assert.equal(bankLogin.status, 200)
  assert.equal(bankLogin.body.user.role, 'bankAdmin')
  const emptyBankDashboard = await request('/api/bank/dashboard', { token: bankLogin.body.token })
  assert.deepEqual(emptyBankDashboard.body, {
    totalCustomers: 0,
    totalTransactionsToday: 0,
    fraudAlerts: 0,
    totalFraudBlocked: 0,
  })

  const invalidSignup = await request('/api/auth/signup', { method: 'POST' })
  assert.equal(invalidSignup.status, 400)

  const customerSignup = await request('/api/auth/signup', {
    method: 'POST',
    body: {
      name: 'Casey Customer',
      email: 'casey@example.test',
      mobile: '1234567890',
      password: 'a-secure-password',
      role: 'bankAdmin',
    },
  })
  assert.equal(customerSignup.status, 201)
  assert.equal(customerSignup.body.user.role, 'customer')

  const duplicateSignup = await request('/api/auth/signup', {
    method: 'POST',
    body: {
      name: 'Casey Customer',
      email: 'casey@example.test',
      mobile: '1234567890',
      password: 'a-secure-password',
    },
  })
  assert.equal(duplicateSignup.status, 409)

  const customerToken = customerSignup.body.token
  const firstPayment = await request('/api/transactions/create', {
    method: 'POST',
    token: customerToken,
    body: { merchant: 'First Merchant', amount: 2501 },
  })
  assert.equal(firstPayment.status, 201)
  assert.equal(firstPayment.body.transaction.status, 'PENDING')
  assert.equal(firstPayment.body.transaction.isNewMerchant, true)
  assert.ok(firstPayment.body.transaction.riskScore >= 50)

  const confirmPayment = await request('/api/transactions/confirm', {
    method: 'POST',
    token: customerToken,
    body: { transactionId: firstPayment.body.transaction.id, response: 'yes' },
  })
  assert.equal(confirmPayment.status, 200)
  assert.equal(confirmPayment.body.transaction.status, 'CONFIRMED')

  const categorizedPayment = await request('/api/transactions/confirm', {
    method: 'POST',
    token: customerToken,
    body: {
      transactionId: firstPayment.body.transaction.id,
      response: 'yes',
      category: 'Shopping',
    },
  })
  assert.equal(categorizedPayment.body.transaction.category, 'Shopping')

  const fraudPayment = await request('/api/transactions/create', {
    method: 'POST',
    token: customerToken,
    body: { merchant: 'Second Merchant', amount: 900 },
  })
  const reportFraud = await request('/api/transactions/confirm', {
    method: 'POST',
    token: customerToken,
    body: { transactionId: fraudPayment.body.transaction.id, response: 'no' },
  })
  assert.equal(reportFraud.body.transaction.status, 'FRAUD')

  const customerTransactions = await request(`/api/transactions/${customerSignup.body.user.id}`, {
    token: customerToken,
  })
  assert.equal(customerTransactions.body.transactions.length, 2)
  assert.equal(customerTransactions.body.transactions.find(item => item.id === firstPayment.body.transaction.id).category, 'Shopping')

  const otherUserTransactions = await request(`/api/transactions/${crypto.randomUUID()}`, {
    token: customerToken,
  })
  assert.equal(otherUserTransactions.status, 403)

  const customerBankAccess = await request('/api/bank/dashboard', { token: customerToken })
  assert.equal(customerBankAccess.status, 403)

  const bankDashboard = await request('/api/bank/dashboard', { token: bankLogin.body.token })
  assert.equal(bankDashboard.status, 200)
  assert.equal(bankDashboard.body.totalCustomers, 1)
  assert.equal(bankDashboard.body.totalTransactionsToday, 2)
  assert.equal(bankDashboard.body.fraudAlerts, 1)
  assert.equal(bankDashboard.body.totalFraudBlocked, 900)

  const login = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'casey@example.test', password: 'a-secure-password' },
  })
  assert.equal(login.status, 200)
  assert.equal(login.body.user.id, customerSignup.body.user.id)
})
