# TransactIQ API

Node.js and Express API with JSON file storage. The checked-in `db.json` contains empty `users`, `sessions`, and `transactions` arrays. Runtime changes are serialized and written through an atomic file replacement.

## Run

```powershell
cd backend
npm install
$env:BANK_ADMIN_EMAILS = "admin@your-bank.example"
npm start
```

The server listens on port `5000` by default to match the frontend API URL. Set `PORT`, `DB_FILE`, or `CORS_ORIGINS` to override the defaults. `CORS_ORIGINS` is a comma-separated origin allowlist.

Only emails in `BANK_ADMIN_EMAILS` receive bank administrator access. Set this before the administrator signs up. Do not accept a role from a signup request.

## Authentication

Sign up with `POST /api/auth/signup`:

```json
{
  "name": "Your Name",
  "email": "you@example.com",
  "mobile": "1234567890",
  "password": "a-password-with-8-or-more-characters"
}
```

Login with `POST /api/auth/login` using `email` and `password`. Both endpoints return a user and a bearer token. Send the token on protected routes as `Authorization: Bearer <token>`. Passwords are stored as scrypt hashes; only token hashes are persisted.

## Endpoints

- `POST /api/auth/signup`
- `POST /api/auth/login`
- `POST /api/transactions/create` — authenticated JSON: `{"merchant":"Merchant name","amount":1250}`
- `POST /api/transactions/confirm` — authenticated JSON: `{"transactionId":"...","response":"yes"}` or `"no"`; a yes response may include a `category` from Grocery, Shopping, Food, Travel, or Other
- `GET /api/transactions/:userId` — authenticated; the ID must match the token owner
- `GET /api/bank/dashboard` — bank administrator only

New-merchant detection compares a merchant against that user's existing transactions. Night hours are 22:00–05:59 in the server's local time. The risk score is calculated from amount (50 points above ₹2,000, otherwise 10), new merchant (25), and night time (25), capped at 100. Confirmation changes pending transactions to `CONFIRMED` or `FRAUD`; it does not contact a bank or card network.

`db.json` contains account and transaction data after use. Protect it, back it up securely, and do not commit a populated database file.

## Tests

```powershell
npm test
```
