# Smile Care — Dental Clinic Management System

> **Tagline:** *"Bigger Smile Line"*  
> **Iteration:** Week 2 Delivery (Authentication, Role-Based Access Control, Password Security, Patient Profiles & Doctor Provisioning)

---

## 1. Preserved Design System

* **Lavender:** `#7770A8` (Primary brand accent, main buttons, active sidebar elements)
* **Mint:** `#E2F2E9` (Secondary container accent, metric badges, pill tags)
* **Light background:** `#F8F7FC` (Body canvas and neutral surfaces)
* **White:** `#FFFFFF` (Cards, modals, sidebars)
* **Text:** `#34344A` (Primary typography and high-contrast headings)

---

## 2. Development Demo Accounts

These accounts are seeded automatically for development and testing:

| Role | Identifier / Username | Password | Profile & Sample Data |
| :--- | :--- | :--- | :--- |
| **Administrator** | `admin@smilecare.com` | `AdminDemo123!` | Super Admin, Full Clinic & Doctor Management |
| **Doctor** | `doctor@smilecare.com` | `DoctorDemo123!` | Dr. Sarah Jenkins (Orthodontics), Dental Suite 1 |
| **Patient** | `patient@smilecare.com`<br>*(or Patient ID: `PT-1001`)* | `PatientDemo123!` | John Doe, Tooth #14 Restoration, 1 Upcoming Checkup, Balance: PKR 0.00 |

---

## 3. Week 2 Features Implemented

* **Real Authentication & Session Management:**
  * Backend session store in SQLite (`sessions` table) with 24-hour expiration.
  * Tamper-proof HTTP-only cookie (`smile_session`) with `SameSite=Lax`.
  * Real logout destroying sessions in the database and expiring client cookies.
* **Backend-Enforced Role-Based Permissions (RBAC):**
  * `requireRole` middleware guarding `/admin/*`, `/doctor/*`, and `/patient/*`.
  * Login role validation: Authenticated account's actual role must match the selected tab (anti-spoofing).
  * Direct URL tampering blocked: Unauthenticated users are redirected to `/login`, while unauthorized roles are redirected to their home dashboard.
* **Password Hashing, Change & Reset:**
  * Passwords hashed using Node's cryptographic `scrypt` with a unique 16-byte random salt.
  * Self-service password change API (`POST /api/change-password`) available across all three roles.
  * Secure password recovery flow (`POST /api/forgot-password` and `POST /api/reset-password`) using one-time cryptographically random tokens.
  * Invalidates existing active sessions upon password reset.
* **Patient Registration & Unique Patient IDs:**
  * Self-registration on login page (`POST /api/register-patient`).
  * Auto-assigns sequential unique **Patient IDs** (e.g. `PT-1001`, `PT-1002`, `PT-1003`...).
  * Captures initial medical profile: DOB, gender, blood group, phone, and known allergies.
* **IDOR & Cross-Patient Privacy Protection:**
  * Strict patient data isolation: Patients querying records (`GET /api/patient/records`) or profile (`GET /api/patient/profile`) can only access their own records.
  * Attempting to query another patient's data by manipulating query parameters or URLs returns `403 Forbidden`.
* **Admin Doctor Account Provisioning:**
  * Administrators can create doctor accounts via the Admin Dashboard or API (`POST /api/admin/doctors`).
  * Auto-generates unique doctor codes (`DOC-101`, `DOC-102`...) and seeds their working schedules.
  * Non-admins attempting to create doctors are rejected with `403 Forbidden`.

---

## 4. How to Run the Application

### Option A: Double-Click Launcher (Windows)
Double-click `run.bat` in the project root folder.

### Option B: Terminal Command
```powershell
node server.js
```
*If Node is not in PATH, use the full runtime path:*
```powershell
& "$env:LOCALAPPDATA\Programs\cursor\resources\app\resources\helpers\node.exe" server.js
```

Once started, open your web browser (Google Chrome) and navigate to:
**http://localhost:3000**

---

## 5. How to Run Verification Tests

Run the Week 2 automated verification test suite:

```powershell
& "$env:LOCALAPPDATA\Programs\cursor\resources\app\resources\helpers\node.exe" test/test_week2.js
```

Run the Week 1 regression test suite:

```powershell
& "$env:LOCALAPPDATA\Programs\cursor\resources\app\resources\helpers\node.exe" test/test_week1.js
```

---

## 6. Architectural Directory Layout

```
SMILE CARE CLINIC/
├── package.json               # Project metadata & npm scripts
├── server.js                  # Native HTTP web server, routing, security headers & session engine
├── run.bat                    # Windows one-click launcher
├── README.md                  # System documentation & run guide
├── middleware/
│   └── auth.js                # Session parser, RBAC guard, patient IDOR privacy guard
├── database/
│   ├── schema.sql             # 11 relational tables, indexes, constraints
│   ├── db.js                  # SQLite connection via node:sqlite & scrypt hashing
│   ├── seed.js                # Demo accounts & clinical test data generator
│   └── smile_care.db          # Persistent SQLite database file
├── public/
│   ├── css/
│   │   ├── style.css          # Design system & tokens (#7770A8, #E2F2E9, #F8F7FC, #34344A)
│   │   ├── login.css          # Common login card, role tabs, modals
│   │   └── dashboard.css      # Fixed staff sidebar, metric cards, tables, responsiveness
│   ├── js/
│   │   ├── login.js           # Dynamic role switching, show/hide password, AJAX login & reset
│   │   └── dashboard.js       # Mobile sidebar toggle, logout handler
│   └── images/
│       ├── logo.svg           # Stylized tooth logo & "Bigger Smile Line" tagline
│       ├── dr-sarah.svg       # Professional avatar for Dr. Sarah Jenkins
│       └── dr-tariq.svg       # Professional avatar for Dr. Tariq Mehmood
├── views/
│   ├── login.html             # The ONE common login page (Admin, Doctor, Patient)
│   ├── reset-password.html    # Secure password reset page
│   ├── admin/
│   │   └── dashboard.html     # Administrator dashboard layout, add doctor modal, change password
│   ├── doctor/
│   │   └── dashboard.html     # Attending doctor workspace layout & change password
│   └── patient/
│       └── dashboard.html     # Patient health portal layout, edit profile & change password
└── test/
    ├── test_week1.js          # Week 1 regression tests (19 tests)
    └── test_week2.js          # Week 2 verification tests (25 tests)
```
