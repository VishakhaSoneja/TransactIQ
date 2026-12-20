import { useEffect, useState } from 'react'
import {
  ArrowLeft, ArrowUpRight, Building2, CreditCard, Download, Eye, EyeOff, UserRound,
} from 'lucide-react'
import {
  apiRequest, clearSession, readSavedCardLastFour, readSession, readTransactionCategories,
  saveCardLastFour, saveSession, saveTransactionCategories,
} from './api'
import './App.css'

const roles = [
  {
    path: '/bank',
    name: 'Bank Admin',
    description: 'View all customers, fraud alerts, ML Risk Score',
    action: 'Enter as Bank',
    Icon: Building2,
  },
  {
    path: '/customer',
    name: 'Customer',
    description: 'Your dashboard, AI Agent, monthly report',
    action: 'Enter as Customer',
    Icon: UserRound,
  },
]

function App() {
  const [route, setRoute] = useState(window.location.pathname)
  const [isExiting, setIsExiting] = useState(false)

  useEffect(() => {
    const handlePopState = () => {
      setRoute(window.location.pathname)
      setIsExiting(false)
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const navigate = path => {
    if (isExiting || path === route) return

    setIsExiting(true)
    window.setTimeout(() => {
      window.history.pushState({}, '', path)
      setRoute(path)
      setIsExiting(false)
    }, 500)
  }

  const logout = () => {
    clearSession()
    navigate('/')
  }

  const activeRole = roles.find(role => role.path === route)

  return (
    <main className={`transactiq-app${isExiting ? ' page-exit' : ''}`} key={route}>
      <div className="particle-field" aria-hidden="true">
        {Array.from({ length: 22 }, (_, index) => (
          <span
            className="particle"
            key={index}
            style={{
              '--particle-x': `${(index * 43 + 11) % 100}%`,
              '--particle-y': `${(index * 61 + 9) % 100}%`,
              '--particle-delay': `${(index % 11) * -1.1}s`,
              '--particle-speed': `${9 + (index % 7)}s`,
            }}
          />
        ))}
      </div>
      <div className="ambient-glow ambient-glow-top" aria-hidden="true" />
      <div className="ambient-glow ambient-glow-bottom" aria-hidden="true" />

      <header className={`brand-header${route === '/customer' ? ' customer-header' : route === '/bank' ? ' bank-header' : ''}`}>
        <a className="brand" href="/" onClick={event => { event.preventDefault(); navigate('/') }} aria-label="TransactIQ home">
          <span className="brand-mark">T</span>
          <span className="brand-name">TRANSACT<span>IQ</span></span>
        </a>
        {(route === '/customer' || route === '/bank') && (
          <button className="home-button customer-home-button" type="button" onClick={() => navigate('/')}>
            <ArrowLeft size={16} /> Back to Home
          </button>
        )}
      </header>

      {route === '/customer' ? (
        <CustomerFlow onLogout={logout} onNavigate={navigate} />
      ) : route === '/bank' ? (
        <BankAdminDashboard onLogout={logout} />
      ) : activeRole ? (
        <section className="destination-panel" aria-live="polite">
          <span className="destination-icon"><activeRole.Icon size={30} strokeWidth={1.7} /></span>
          <h1 className="destination-title">{activeRole.name}</h1>
          <p className="destination-copy">{activeRole.description}</p>
          <button className="home-button" type="button" onClick={() => navigate('/')}>
            <ArrowLeft size={17} /> Back to home
          </button>
        </section>
      ) : (
        <section className="landing-content">
          <p className="tagline">Every Transaction. Smarter Decisions.</p>
          <h1 className="landing-heading">Welcome to <span>TransactIQ</span></h1>

          <div className="role-cards" aria-label="Choose your account type">
            {roles.map(({ path, name, description, action, Icon }, index) => (
              <button
                className="role-card"
                key={path}
                style={{ '--card-delay': `${0.62 + index * 0.2}s` }}
                onClick={() => navigate(path)}
                type="button"
              >
                <span className="role-icon"><Icon size={28} strokeWidth={1.7} /></span>
                <span className="role-name">{name}</span>
                <span className="role-description">{description}</span>
                <span className="role-action">{action}<ArrowUpRight size={17} /></span>
                <span className="card-edge" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}

      <footer className="site-footer">
        <span>TransactIQ</span><i aria-hidden="true" /> AI + ML Fraud Detection
      </footer>
    </main>
  )
}

function BankAdminDashboard({ onLogout }) {
  const [session, setSession] = useState(() => readSession())
  const [dashboard, setDashboard] = useState(null)
  const [isLoading, setIsLoading] = useState(false)
  const [authMode, setAuthMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [mobile, setMobile] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [invitationCode, setInvitationCode] = useState('')
  const [formError, setFormError] = useState('')
  const [formNotice, setFormNotice] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!session?.token || session.role !== 'bankAdmin') return

    let cancelled = false
    apiRequest('/api/bank/dashboard', { token: session.token })
      .then(data => {
        if (!cancelled) setDashboard(data)
      })
      .catch(error => {
        if (cancelled) return
        setFormError(error.message)
        if (error.status === 401 || error.status === 403) {
          clearSession()
          setSession(null)
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => { cancelled = true }
  }, [session?.token, session?.role])

  const handleLogin = async event => {
    event.preventDefault()
    setFormError('')
    setFormNotice('')
    setDashboard(null)
    setIsLoading(true)
    setIsSubmitting(true)
    try {
      const result = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: email.trim(), password },
      })
      if (result.user.role !== 'bankAdmin') {
        throw new Error('This account does not have bank administrator access.')
      }
      saveSession(result)
      setSession({
        token: result.token,
        userId: result.user.id,
        name: result.user.name,
        role: result.user.role,
      })
      setPassword('')
    } catch (error) {
      setFormError(error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSignup = async event => {
    event.preventDefault()
    setFormError('')
    setFormNotice('')
    if (password !== confirmPassword) {
      setFormError('Passwords do not match.')
      return
    }

    setIsSubmitting(true)
    try {
      const result = await apiRequest('/api/auth/bank-admin/signup', {
        method: 'POST',
        body: {
          name: name.trim(),
          email: email.trim(),
          mobile,
          password,
          confirmPassword,
          invitationCode,
        },
      })
      setAuthMode('login')
      setFormNotice(result.message)
      setName('')
      setMobile('')
      setPassword('')
      setConfirmPassword('')
      setInvitationCode('')
    } catch (error) {
      setFormError(error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!session?.token || session.role !== 'bankAdmin') {
    return (
      <section className="customer-view">
        <form
          className="customer-signin customer-stage bank-login-card"
          noValidate
          onSubmit={authMode === 'signup' ? handleSignup : handleLogin}
        >
          <div className="customer-title-block">
            <h1 className="customer-title">
              {authMode === 'signup' ? 'Bank Admin Sign Up' : 'Bank Admin Sign In'}
            </h1>
          </div>
          <div className="customer-fields">
            {authMode === 'signup' && (
              <>
                <label className="customer-field">
                  <span>Name</span>
                  <input autoComplete="name" required value={name} onChange={event => { setName(event.target.value); setFormError('') }} />
                </label>
                <label className="customer-field">
                  <span>Mobile Number</span>
                  <input autoComplete="tel" inputMode="numeric" required type="tel" value={mobile} onChange={event => { setMobile(event.target.value); setFormError('') }} />
                </label>
              </>
            )}
            <label className="customer-field">
              <span>Email Address</span>
              <input autoComplete="username" required type="email" value={email} onChange={event => { setEmail(event.target.value); setFormError('') }} />
            </label>
            <label className="customer-field">
              <span>Password</span>
              <input autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'} required type="password" value={password} onChange={event => { setPassword(event.target.value); setFormError('') }} />
            </label>
            {authMode === 'signup' && (
              <>
                <label className="customer-field">
                  <span>Confirm Password</span>
                  <input autoComplete="new-password" required type="password" value={confirmPassword} onChange={event => { setConfirmPassword(event.target.value); setFormError('') }} />
                </label>
                <label className="customer-field">
                  <span>Invitation Code</span>
                  <input autoComplete="off" required type="password" value={invitationCode} onChange={event => { setInvitationCode(event.target.value); setFormError('') }} />
                </label>
              </>
            )}
          </div>
          {formError && <p className="customer-form-error" role="alert">{formError}</p>}
          {formNotice && <p className="customer-form-error" role="status">{formNotice}</p>}
          <button className="connect-button" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Please wait...' : authMode === 'signup' ? 'Create Admin Account' : 'Sign In'}
          </button>
          <p className="auth-mode-switch">
            {authMode === 'signup' ? 'Already registered?' : 'Have an administrator invitation?'}
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === 'signup' ? 'login' : 'signup')
                setFormError('')
                setFormNotice('')
              }}
            >
              {authMode === 'signup' ? 'Sign In' : 'Create Admin Account'}
            </button>
          </p>
        </form>
      </section>
    )
  }

  const dashboardIsLoading = isLoading || (!dashboard && !formError)
  const shownValue = value => dashboard ? value : dashboardIsLoading ? 'Loading...' : '—'

  return (
    <section className="bank-admin-dashboard">
      <div className="bank-dashboard-heading">
        <div>
          <p className="dashboard-eyebrow">TRANSACTION SECURITY</p>
          <h1>Bank Admin Dashboard</h1>
        </div>
        <div className="dashboard-actions">
          <span className="bank-admin-name">{session.name}</span>
          <button className="dashboard-logout" type="button" onClick={onLogout}>Logout</button>
        </div>
      </div>

      <section className="bank-metrics" aria-label="Bank overview">
        <article className="bank-metric"><p>Total Customers</p><strong>{shownValue(dashboard?.totalCustomers)}</strong></article>
        <article className="bank-metric"><p>Total Transactions Today</p><strong>{shownValue(dashboard?.totalTransactionsToday)}</strong></article>
        <article className="bank-metric fraud-metric"><p>Fraud Alerts</p><strong>{shownValue(dashboard?.fraudAlerts)}</strong></article>
        <article className="bank-metric"><p>Total Fraud Blocked</p><strong>{shownValue(dashboard ? formatAmount(dashboard.totalFraudBlocked) : null)}</strong></article>
      </section>

      {formError && <p className="customer-form-error bank-dashboard-error" role="alert">{formError}</p>}

      <section className="bank-table-card">
        <div className="transactions-heading">
          <div><h2>Fraud Alerts from Customers</h2><p>Review and act on reported transactions.</p></div>
        </div>
        <div className="transactions-scroll">
          <table className="bank-table fraud-alert-table">
            <thead>
              <tr><th>Customer</th><th>Card</th><th>Transaction</th><th>ML Risk Score</th><th>Customer Response</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              <tr>
                <td className="bank-empty-state" colSpan={7}>
                  {dashboard?.fraudAlerts
                    ? `${dashboard.fraudAlerts} fraud alert${dashboard.fraudAlerts === 1 ? '' : 's'} recorded. This endpoint provides summary counts only.`
                    : 'No fraud alerts yet'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="bank-table-card all-customers-card">
        <div className="transactions-heading">
          <div><h2>All Customers</h2><p>Customer accounts and spending overview.</p></div>
        </div>
        <div className="transactions-scroll">
          <table className="bank-table">
            <thead><tr><th>Customer</th><th>Card</th><th>Total Spent</th><th>Risk</th></tr></thead>
            <tbody>
              <tr>
                <td className="bank-empty-state" colSpan={4}>
                  {dashboard?.totalCustomers
                    ? `${dashboard.totalCustomers} customer account${dashboard.totalCustomers === 1 ? '' : 's'} included in the summary. Account details are not returned by this endpoint.`
                    : 'No customers yet'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </section>
  )
}

const formatAmount = amount => `₹${amount.toLocaleString('en-IN')}`

function CustomerFlow({ onLogout, onNavigate }) {
  const [session, setSession] = useState(() => {
    const storedSession = readSession()
    return storedSession?.role === 'customer' ? storedSession : null
  })
  const [authMode, setAuthMode] = useState('signup')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [mobile, setMobile] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [cardholder, setCardholder] = useState('')
  const [cardNumber, setCardNumber] = useState('')
  const [expiry, setExpiry] = useState('')
  const [cvv, setCvv] = useState('')
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (readSession()?.role === 'bankAdmin') onNavigate('/bank')
  }, [onNavigate])

  const handleCardKeyDown = event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (/^\d$/.test(event.key)) {
      event.preventDefault()
      setCardNumber(current => current.length < 19 ? current + event.key : current)
      setFormError('')
    } else if (event.key === 'Backspace') {
      event.preventDefault()
      setCardNumber(current => current.slice(0, -1))
      setFormError('')
    } else if (event.key === 'Delete') {
      event.preventDefault()
      setCardNumber('')
      setFormError('')
    } else if (event.key.length === 1) {
      event.preventDefault()
    }
  }

  const handleCardInput = event => {
    const { inputType, data } = event.nativeEvent
    if (inputType === 'insertText' && data) {
      const digits = data.replace(/\D/g, '')
      setCardNumber(current => `${current}${digits}`.slice(0, 19))
    } else if (inputType === 'deleteContentBackward') {
      setCardNumber(current => current.slice(0, -1))
    } else if (inputType === 'insertReplacementText') {
      setCardNumber(event.currentTarget.value.replace(/\D/g, '').slice(0, 19))
    }
  }

  const handleCardPaste = event => {
    event.preventDefault()
    const digits = event.clipboardData.getData('text').replace(/\D/g, '')
    setCardNumber(current => `${current}${digits}`.slice(0, 19))
    setFormError('')
  }

  const handleSubmit = async event => {
    event.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Enter a valid email address.')
      return
    }
    if (password.length < 8) {
      setFormError('Password must be at least 8 characters.')
      return
    }
    if (authMode === 'signup') {
      if (fullName.trim().length < 3) {
        setFormError('Full Name must be at least 3 characters.')
        return
      }
      if (!/^\d{10}$/.test(mobile)) {
        setFormError('Mobile Number must contain exactly 10 digits.')
        return
      }
      if (cardNumber.length !== 16) {
        setFormError('Credit Card Number must contain exactly 16 digits.')
        return
      }
      if (!cardholder.trim()) {
        setFormError('Enter the cardholder name.')
        return
      }
      if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry)) {
        setFormError('Enter an expiry date in MM/YY format.')
        return
      }
      if (!/^\d{3,4}$/.test(cvv)) {
        setFormError('Enter a valid CVV.')
        return
      }
    }

    setFormError('')
    setIsSubmitting(true)
    try {
      const result = await apiRequest(`/api/auth/${authMode}`, {
        method: 'POST',
        body: authMode === 'signup'
          ? { name: fullName.trim(), email: email.trim(), mobile, password }
          : { email: email.trim(), password },
      })
      saveSession(result)
      if (authMode === 'signup') saveCardLastFour(result.user.id, cardNumber.slice(-4))
      setPassword('')
      setCardNumber('')
      setCvv('')
      if (result.user.role === 'bankAdmin') {
        onNavigate('/bank')
        return
      }
      setSession({
        token: result.token,
        userId: result.user.id,
        name: result.user.name,
        role: result.user.role,
      })
    } catch (error) {
      setFormError(error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSessionExpired = () => {
    clearSession()
    setSession(null)
    setAuthMode('login')
    setFormError('Your session expired. Sign in again.')
  }

  return (
    <section className="customer-view">
      {session ? (
        <CustomerDashboard
          key="customer-dashboard"
          session={session}
          lastFour={readSavedCardLastFour(session.userId)}
          onLogout={onLogout}
          onSessionExpired={handleSessionExpired}
        />
      ) : (
        <form className="customer-signin customer-stage" noValidate onSubmit={handleSubmit}>
          <div className="customer-title-block">
            <h1 className="customer-title">{authMode === 'signup' ? 'Customer Sign Up' : 'Customer Sign In'}</h1>
          </div>

          {authMode === 'signup' && (
            <section className="customer-form-section">
              <h2>Personal Details</h2>
              <div className="customer-fields">
                <label className="customer-field">
                  <span>Full Name</span>
                  <input autoComplete="name" minLength={3} required value={fullName} onChange={event => { setFullName(event.target.value); setFormError('') }} />
                </label>
                <label className="customer-field">
                  <span>Mobile Number</span>
                  <input autoComplete="tel" inputMode="numeric" pattern="[0-9]{10}" required type="tel" value={mobile} onChange={event => { setMobile(event.target.value); setFormError('') }} />
                </label>
              </div>
            </section>
          )}

          <section className="customer-form-section">
            <h2>{authMode === 'signup' ? 'Account Details' : 'Sign In'}</h2>
            <div className="customer-fields">
              <label className="customer-field">
                <span>Email Address</span>
                <input autoComplete="email" required type="email" value={email} onChange={event => { setEmail(event.target.value); setFormError('') }} />
              </label>
              <label className="customer-field">
                <span>{authMode === 'signup' ? 'Create Password' : 'Password'}</span>
                <span className="password-input-wrap">
                  <input
                    autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                    required
                    minLength={8}
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={event => { setPassword(event.target.value); setFormError('') }}
                  />
                  <button
                    className="visibility-button"
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword(value => !value)}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </span>
              </label>
            </div>
          </section>

          {authMode === 'signup' && (
            <section className="customer-form-section">
              <h2>Credit Card Details</h2>
              <div className="customer-fields">
                <label className="customer-field">
                  <span>Cardholder Name</span>
                  <input autoComplete="cc-name" required value={cardholder} onChange={event => { setCardholder(event.target.value); setFormError('') }} />
                </label>
                <label className="customer-field">
                  <span>Credit Card Number</span>
                  <input
                    autoComplete="cc-number"
                    aria-label="Credit Card Number"
                    inputMode="numeric"
                    placeholder="**** **** **** 1234"
                    required
                    type="text"
                    value={cardNumber ? `**** **** **** ${cardNumber.slice(-4)}` : ''}
                    onKeyDown={handleCardKeyDown}
                    onChange={event => { handleCardInput(event); setFormError('') }}
                    onPaste={handleCardPaste}
                  />
                </label>
                <label className="customer-field">
                  <span>Expiry Date (MM/YY)</span>
                  <input
                    autoComplete="cc-exp"
                    inputMode="numeric"
                    maxLength={5}
                    placeholder="MM/YY"
                    required
                    value={expiry}
                    onChange={event => {
                      const digits = event.target.value.replace(/\D/g, '').slice(0, 4)
                      setExpiry(digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits)
                      setFormError('')
                    }}
                  />
                </label>
                <label className="customer-field">
                  <span>CVV</span>
                  <input
                    autoComplete="cc-csc"
                    inputMode="numeric"
                    maxLength={4}
                    pattern="\d{3,4}"
                    required
                    type="password"
                    value={cvv}
                    onChange={event => { setCvv(event.target.value.replace(/\D/g, '').slice(0, 4)); setFormError('') }}
                  />
                </label>
              </div>
              <p className="card-security-note"><CreditCard size={16} /> Card number and CVV stay in this browser and are not sent to the backend.</p>
            </section>
          )}

          {formError && <p className="customer-form-error" role="alert">{formError}</p>}
          <button className="connect-button" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Please wait...' : authMode === 'signup' ? 'Create Account & Continue' : 'Sign In'}
            {!isSubmitting && authMode === 'signup' && <ArrowUpRight size={17} />}
          </button>
          <p className="auth-mode-switch">
            {authMode === 'signup' ? 'Already have an account?' : 'New to TransactIQ?'}
            <button type="button" onClick={() => { setAuthMode(authMode === 'signup' ? 'login' : 'signup'); setFormError('') }}>
              {authMode === 'signup' ? 'Sign In' : 'Create Account'}
            </button>
          </p>
        </form>
      )}
    </section>
  )
}

function CustomerDashboard({ session, lastFour, onLogout, onSessionExpired }) {
  const [transactions, setTransactions] = useState([])
  const [paymentMerchant, setPaymentMerchant] = useState('')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentError, setPaymentError] = useState('')
  const [dashboardError, setDashboardError] = useState('')
  const [pendingPayment, setPendingPayment] = useState(null)
  const [agentMessages, setAgentMessages] = useState([])
  const [categories, setCategories] = useState(() => readTransactionCategories())
  const [isLoadingTransactions, setIsLoadingTransactions] = useState(true)
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false)
  const [isConfirmingPayment, setIsConfirmingPayment] = useState(false)

  useEffect(() => {
    let cancelled = false
    apiRequest(`/api/transactions/${encodeURIComponent(session.userId)}`, { token: session.token })
      .then(data => {
        if (cancelled) return
        const savedCategories = readTransactionCategories()
        setTransactions(data.transactions.map(transaction => ({
          ...transaction,
          category: transaction.category || savedCategories[transaction.id] || 'Uncategorized',
        })))
        setDashboardError('')
      })
      .catch(error => {
        if (cancelled) return
        if (error.status === 401) {
          onSessionExpired()
          return
        }
        setDashboardError(error.message)
      })
      .finally(() => {
        if (!cancelled) setIsLoadingTransactions(false)
      })
    return () => { cancelled = true }
  }, [session.token, session.userId, onSessionExpired])

  const [currentMonth] = useState(() => new Date())
  const totalSpent = transactions
    .filter(transaction => {
      const createdAt = new Date(transaction.createdAt)
      return transaction.status === 'CONFIRMED'
        && createdAt.getFullYear() === currentMonth.getFullYear()
        && createdAt.getMonth() === currentMonth.getMonth()
    })
    .reduce((sum, transaction) => sum + transaction.amount, 0)

  const addAgentMessages = newMessages => {
    const messageGroup = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    setAgentMessages(current => [
      ...current,
      ...newMessages.map((message, index) => ({ ...message, id: `${messageGroup}-${index}` })),
    ])
  }

  const addPayment = async event => {
    event.preventDefault()
    const merchant = paymentMerchant.trim()
    const amount = Number(paymentAmount)
    if (!merchant) {
      setPaymentError('Enter a merchant name.')
      return
    }
    if (!paymentAmount || !Number.isFinite(amount) || amount <= 0) {
      setPaymentError('Enter an amount greater than zero.')
      return
    }

    setPaymentError('')
    setIsSubmittingPayment(true)
    try {
      const result = await apiRequest('/api/transactions/create', {
        method: 'POST',
        token: session.token,
        body: { merchant, amount },
      })
      const payment = {
        ...result.transaction,
        category: 'Uncategorized',
        riskScore: result.transaction.riskScore,
      }
      setTransactions(current => [payment, ...current.filter(item => item.id !== payment.id)])
      setPendingPayment({ ...payment, step: 'confirmation' })
      setPaymentMerchant('')
      setPaymentAmount('')
      addAgentMessages([{
        role: 'agent',
        text: `New payment detected: ${formatAmount(payment.amount)} at ${payment.merchant}. Did you make this payment? ML Risk Score: ${payment.riskScore} (${payment.riskLevel}).`,
        action: 'confirm',
        paymentId: payment.id,
      }])
    } catch (error) {
      if (error.status === 401) onSessionExpired()
      else setPaymentError(error.message)
    } finally {
      setIsSubmittingPayment(false)
    }
  }

  const confirmPayment = async () => {
    if (!pendingPayment || pendingPayment.step !== 'confirmation') return
    setIsConfirmingPayment(true)
    try {
      const result = await apiRequest('/api/transactions/confirm', {
        method: 'POST',
        token: session.token,
        body: { transactionId: pendingPayment.id, response: 'yes' },
      })
      setTransactions(current => current.map(transaction => (
        transaction.id === result.transaction.id
          ? { ...transaction, ...result.transaction }
          : transaction
      )))
      setPendingPayment(current => ({ ...current, ...result.transaction, step: 'category' }))
      addAgentMessages([
        { role: 'customer', text: 'Yes' },
        {
          role: 'agent',
          text: 'What did you buy? Select Category:',
          action: 'category',
          paymentId: pendingPayment.id,
        },
      ])
    } catch (error) {
      if (error.status === 401) onSessionExpired()
      else setPaymentError(error.message)
    } finally {
      setIsConfirmingPayment(false)
    }
  }

  const categorizePayment = async category => {
    if (!pendingPayment || pendingPayment.step !== 'category') return
    setIsConfirmingPayment(true)
    try {
      const result = await apiRequest('/api/transactions/confirm', {
        method: 'POST',
        token: session.token,
        body: { transactionId: pendingPayment.id, response: 'yes', category },
      })
      const updatedCategories = { ...categories, [pendingPayment.id]: category }
      setCategories(updatedCategories)
      saveTransactionCategories(updatedCategories)
      setTransactions(current => current.map(transaction => (
        transaction.id === pendingPayment.id
          ? { ...transaction, ...result.transaction }
          : transaction
      )))
      setPendingPayment(null)
      addAgentMessages([
        { role: 'customer', text: category },
        { role: 'agent', text: `Payment added under ${category}.` },
      ])
    } catch (error) {
      if (error.status === 401) onSessionExpired()
      else setPaymentError(error.message)
    } finally {
      setIsConfirmingPayment(false)
    }
  }

  const reportFraud = async () => {
    if (!pendingPayment || pendingPayment.step !== 'confirmation') return
    setIsConfirmingPayment(true)
    try {
      const result = await apiRequest('/api/transactions/confirm', {
        method: 'POST',
        token: session.token,
        body: { transactionId: pendingPayment.id, response: 'no' },
      })
      setTransactions(current => current.map(transaction => (
        transaction.id === result.transaction.id
          ? { ...transaction, ...result.transaction }
          : transaction
      )))
      setPendingPayment(null)
      addAgentMessages([
        { role: 'customer', text: 'No' },
        { role: 'agent', text: 'Alert! Fraud reported to Bank.' },
      ])
    } catch (error) {
      if (error.status === 401) onSessionExpired()
      else setPaymentError(error.message)
    } finally {
      setIsConfirmingPayment(false)
    }
  }

  return (
    <section className="customer-dashboard customer-stage">
      <div className="dashboard-welcome">
        <div>
          <p className="dashboard-eyebrow">CUSTOMER DASHBOARD</p>
          <h1>Hello, <span>{session.name}</span></h1>
        </div>
        <div className="dashboard-actions">
          <div className="connected-card">
            <CreditCard size={19} />
            <span>Connected Card</span>
            <strong>{lastFour ? `**** ${lastFour}` : 'Not connected'}</strong>
          </div>
          <button className="dashboard-logout" type="button" onClick={onLogout}>Logout</button>
        </div>
      </div>

      <form className="payment-entry-card" noValidate onSubmit={addPayment}>
        <div className="transactions-heading">
          <div><h2>Add Payment</h2><p>Enter a payment to review it with the AI Agent.</p></div>
        </div>
        <div className="payment-entry-fields">
          <label className="customer-field">
            <span>Merchant Name</span>
            <input
              required
              type="text"
              value={paymentMerchant}
              disabled={Boolean(pendingPayment) || isSubmittingPayment}
              onChange={event => { setPaymentMerchant(event.target.value); setPaymentError('') }}
            />
          </label>
          <label className="customer-field">
            <span>Amount</span>
            <input
              required
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              value={paymentAmount}
              disabled={Boolean(pendingPayment) || isSubmittingPayment}
              onChange={event => { setPaymentAmount(event.target.value); setPaymentError('') }}
            />
          </label>
          <button className="connect-button add-payment-button" type="submit" disabled={Boolean(pendingPayment) || isSubmittingPayment}>
            {isSubmittingPayment ? 'Adding Payment...' : 'Add New Payment'}
          </button>
        </div>
        {paymentError && <p className="customer-form-error" role="alert">{paymentError}</p>}
      </form>

      {dashboardError && <p className="customer-form-error" role="alert">{dashboardError}</p>}

      <div className="dashboard-grid">
        <section className="spent-card">
          <p>Total Spent this month</p>
          <strong>{formatAmount(totalSpent)}</strong>
          <span>This month</span>
        </section>
        <aside className="agent-card">
          <div className="agent-heading"><span className="agent-icon"><CreditCard size={18} /></span><div><h2>AI Agent</h2><p>Transaction assistant</p></div></div>
          <div className="agent-chat" aria-live="polite">
            {agentMessages.length === 0 ? (
              <p className="agent-empty-state">No transactions to review yet.</p>
            ) : agentMessages.map(message => (
              <div className={`agent-chat-message ${message.role === 'customer' ? 'customer-message' : ''}`} key={message.id}>
                <p>{message.text}</p>
                {message.action === 'confirm' && message.paymentId === pendingPayment?.id && pendingPayment?.step === 'confirmation' && (
                  <div className="chat-actions">
                    <button className="chat-yes" type="button" disabled={isConfirmingPayment} onClick={confirmPayment}>Yes</button>
                    <button className="chat-no" type="button" disabled={isConfirmingPayment} onClick={reportFraud}>No</button>
                  </div>
                )}
                {message.action === 'category' && message.paymentId === pendingPayment?.id && pendingPayment?.step === 'category' && (
                  <div className="chat-categories">
                    {['Grocery', 'Shopping', 'Food', 'Travel', 'Other'].map(category => (
                      <button key={category} type="button" disabled={isConfirmingPayment} onClick={() => categorizePayment(category)}>{category}</button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </aside>
      </div>

      <section className="transactions-card">
        <div className="transactions-heading"><div><h2>Recent Transactions</h2><p>Your latest card activity</p></div></div>
        <div className="transactions-scroll">
          <table className="transactions-table">
            <thead><tr><th>Date</th><th>Merchant</th><th>Amount</th><th>Category</th><th>ML Risk Score</th><th>Status</th></tr></thead>
            <tbody>
              {transactions.length ? transactions.map(transaction => (
                <tr className={transaction.status === 'FRAUD' ? 'fraud-transaction' : ''} key={transaction.id}>
                  <td>{new Date(transaction.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td className="transaction-merchant">{transaction.merchant}</td>
                  <td>{formatAmount(transaction.amount)}</td>
                  <td>{transaction.category || categories[transaction.id] || 'Uncategorized'}</td>
                  <td>
                    <span className={`risk-score ${(transaction.riskLevel || 'LOW').toLowerCase()}`}>
                      {transaction.riskScore} <span>({transaction.riskLevel || 'LOW'})</span>
                    </span>
                  </td>
                  <td><span className={`transaction-status ${transaction.status === 'FRAUD' ? 'fraud-status' : ''}`}>{transaction.status}</span></td>
                </tr>
              )) : <tr><td className="customer-empty-state" colSpan={6}>
                {isLoadingTransactions ? 'Loading your transactions...' : 'No transactions yet'}
              </td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <p className="risk-model-note">The backend calculates each risk score using amount, merchant history and transaction time.</p>

      <div className="report-actions">
        <button className="connect-button report-button" type="button" onClick={() => downloadMonthlyReport(transactions, categories)}>
          <Download size={17} /> Download Monthly Report (CSV)
        </button>
      </div>
    </section>
  )
}

function downloadMonthlyReport(transactions, categories) {
  const rows = [
    ['Date', 'Merchant', 'Amount', 'Category', 'ML Risk Score', 'Status'],
    ...transactions.map(transaction => [
      new Date(transaction.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
      transaction.merchant,
      transaction.amount,
      transaction.category || categories[transaction.id] || 'Uncategorized',
      transaction.riskScore,
      transaction.status,
    ]),
  ]
  const csv = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n')
  const blobUrl = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const downloadLink = document.createElement('a')
  downloadLink.href = blobUrl
  downloadLink.download = 'transactiq-monthly-report.csv'
  document.body.appendChild(downloadLink)
  downloadLink.click()
  window.setTimeout(() => {
    downloadLink.remove()
    URL.revokeObjectURL(blobUrl)
  }, 1000)
}

export default App
