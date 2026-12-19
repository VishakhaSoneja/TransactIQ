const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'

const storageKeys = {
  token: 'transactiqToken',
  userId: 'transactiqUserId',
  name: 'transactiqUserName',
  role: 'transactiqUserRole',
  cardOwnerId: 'transactiqCardOwnerId',
  cardLastFour: 'transactiqCardLastFour',
  categories: 'transactiqCategories',
}

export async function apiRequest(endpoint, { token, method = 'GET', body } = {}) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let response
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error(`Unable to reach the TransactIQ API at ${API_BASE_URL}.`)
  }

  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error('The TransactIQ API returned an invalid response.')
  }
  if (!response.ok) {
    const error = new Error(payload.error || `Request failed with status ${response.status}.`)
    error.status = response.status
    throw error
  }
  return payload
}

export function readSession() {
  const token = localStorage.getItem(storageKeys.token)
  const userId = localStorage.getItem(storageKeys.userId)
  if (!token || !userId) return null
  return {
    token,
    userId,
    name: localStorage.getItem(storageKeys.name) || '',
    role: localStorage.getItem(storageKeys.role) || 'customer',
  }
}

export function saveSession({ token, user }) {
  localStorage.setItem(storageKeys.token, token)
  localStorage.setItem(storageKeys.userId, user.id)
  localStorage.setItem(storageKeys.name, user.name)
  localStorage.setItem(storageKeys.role, user.role)
}

export function clearSession() {
  Object.values(storageKeys).forEach(key => localStorage.removeItem(key))
}

export function readSavedCardLastFour(userId) {
  if (localStorage.getItem(storageKeys.cardOwnerId) !== userId) return ''
  return localStorage.getItem(storageKeys.cardLastFour) || ''
}

export function saveCardLastFour(userId, lastFour) {
  localStorage.setItem(storageKeys.cardOwnerId, userId)
  localStorage.setItem(storageKeys.cardLastFour, lastFour)
}

export function readTransactionCategories() {
  try {
    return JSON.parse(localStorage.getItem(storageKeys.categories) || '{}')
  } catch {
    return {}
  }
}

export function saveTransactionCategories(categories) {
  localStorage.setItem(storageKeys.categories, JSON.stringify(categories))
}
