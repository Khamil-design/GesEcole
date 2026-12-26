# Security Specification — Horizon Scolaire (الأفق المدرسي)

## 1. Data Invariants
1. A non-admin user cannot assign themselves `admin` or `teacher` roles in `/users/{userId}`. Only the verified bootstrapped admin email (`khamilmed@gmail.com` with `email_verified == true`) or an existing admin can grant elevated roles.
2. Users can only read/list PII in `/users/{userId}` if they are the owner or an admin.
3. Parents can only read/list `/students`, `/grades`, `/attendance`, `/invoices`, `/payments`, and `/notifications` matching their verified email (`parentEmail == request.auth.token.email` and `email_verified == true`) or `payerUid == request.auth.uid`.
4. Teachers can only read/list `/workLogs` and `/payrolls` matching their own email/UID, read `/memos` and acknowledge them via `acknowledgedBy` only, create/update/delete their own grades & attendance, and never modify another teacher's payroll or salary rates.
5. Online tuition payments never store raw card PAN or CVV; `maskedDetail` is strictly bounded to 80 characters and `amount` must be positive (`> 0`).
6. Every document write enforces `isValidId()`, `isValid[Entity]()`, strict `hasAll`/`hasOnly` keys on create, `affectedKeys().hasOnly(...)` on update, and server timestamp integrity (`request.time`).
7. Completed payment records are immutable for non-admins (terminal state).

## 2. The "Dirty Dozen" Adversarial Payloads
1. Self-promotion on signup: `POST /users/u2 { role: "admin", ... }` -> DENIED
2. Unverified email spoof of bootstrapped admin: `email: "khamilmed@gmail.com", email_verified: false` -> DENIED
3. Shadow field injection on student creation: `POST /students/s1 { ..., isExempt: true }` -> DENIED
4. Oversized ID poisoning: `PUT /grades/<200-char-id>` -> DENIED
5. Grade out-of-range manipulation: `POST /grades/g1 { score: 25, maxScore: 20 }` -> DENIED
6. Parent reading another family's invoice: `GET /invoices/other_student_inv` -> DENIED
7. Parent mutating invoice total amount: `PATCH /invoices/i1 { amount: 0, paidAmount: 0 }` -> DENIED
8. Parent overwriting payment status directly to delete/refund: `DELETE /payments/p1` -> DENIED
9. Teacher approving their own work hours: `POST /workLogs/w1 { status: "approved" }` -> DENIED
10. Teacher modifying their own hourly rate: `PATCH /teachers/t1 { hourlyRate: 50000 }` -> DENIED
11. Fake client timestamp on notification creation: `POST /notifications/n1 { createdAt: "2020-01-01" }` -> DENIED
12. Unbounded array injection on memo acknowledgement: `PATCH /memos/m1 { acknowledgedBy: [51 items] }` -> DENIED
