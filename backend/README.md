# TransactIQ API

Node.js and Express API with JSON file storage. The checked-in `db.json` contains empty `users`, `sessions`, and `transactions` arrays. Runtime changes are serialized and written through an atomic file replacement.

## Run

```powershell
cd backend
npm install
$env:BANK_ADMIN_INVITATION_CODE = "<random, high-entropy, single-use code>"
npm start
```

The server listens on port `5000` by default to match the frontend API URL. Set `PORT`, `DB_FILE`, or `CORS_ORIGINS` to override the defaults. `CORS_ORIGINS` is a comma-separated origin allowlist.

## Bank administrator registration

Set `BANK_ADMIN_INVITATION_CODE` only in the backend environment (for example, Render or the local backend shell). It must contain at least 32 UTF-8 bytes. Generate a long random code with `node -p "require('node:crypto').randomBytes(32).toString('base64url')"`, share it only with the intended administrator, and never put it in frontend environment variables or source control. The backend compares its hash and stores that hash on the newly authorized administrator record as part of the serialized JSON update. This makes the code single-use, including across server restarts. To invite another administrator, rotate the environment variable to a new code.

Open the Bank Admin page and choose **Create Admin Account**. Registration requires name, email, mobile number, password, matching confirmation, and the invitation code. After registration, sign in with the new credentials. If the email already belongs to a customer account, the invitation flow requires that account's current password before promoting it, preserving the existing user and transactions. Ordinary customer signup always creates a customer role; the backend does not accept a role from the request.

Existing administrators previously authorized only through `BANK_ADMIN_EMAILS` will need to complete the invitation flow with their existing email and password to persist their administrator role. `BANK_ADMIN_EMAILS` no longer grants access.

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
- `POST /api/auth/bank-admin/signup` — requires the configured one-time invitation code and matching password confirmation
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
