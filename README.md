# JobSphere

JobSphere is a role-based job and internship platform with a React frontend, FastAPI backend, and MongoDB persistence.

## Requirements

- Node.js 20.19+ or 22.12+
- Python 3.11+
- MongoDB running locally, or a MongoDB connection URI

## Run locally

1. Copy `Backend/.env.example` to `Backend/.env`. Set `MONGO_URI` and replace `JWT_SECRET` with a long random value.
2. Start the API:

   ```powershell
   .venv\Scripts\python.exe -m pip install -r Backend\requirements.txt
   .venv\Scripts\python.exe -m uvicorn main:app --app-dir Backend --reload --port 8000
   ```

3. In another terminal, start the frontend:

   ```powershell
   cd Frontend
   npm install
   npm run dev
   ```

The frontend runs at `http://localhost:5173`. FastAPI's interactive API documentation is at `http://localhost:8000/docs`.

## Accounts and data

The API seeds the sole administrator into MongoDB's `Admin` collection on first startup. The initial account is `gimadmin123@gmail.com` with password `Gima123456`; change these through `ADMIN_EMAIL` and `ADMIN_PASSWORD` before the first production startup. Existing admin records are not overwritten. New company and applier accounts are saved in `Companies` and `Appliers`; passwords are bcrypt-hashed. Admin accounts cannot be created through public signup.

Use a unique, private `JWT_SECRET` outside local development. The interface keeps role-aware dashboard navigation, notifications, settings, and logout available to all three roles.

## Company and applier workflows

Company accounts can create draft postings, edit them, publish, pause, close, or delete them. Internship postings include duration, skills, allowance, and eligibility. The Applications workspace supports status/search filters, status updates, and authorized CV downloads; shortlisted candidates can be compared by education, skills, experience, and CV availability. Interviews support scheduling, status changes, and recorded feedback. All company actions are scoped to the signed-in company. Appliers can browse active opportunities and submit education, skills, experience, and an optional PDF/DOC/DOCX CV.

Company profiles are stored on the matching `Companies` record, including contact details; PNG, JPEG, and WebP logos are stored in MongoDB GridFS. Job postings, applications, interviews, notifications, and company activity use the `JobPostings`, `Applications`, `Interviews`, `Notifications`, and `CompanyActivities` collections. CVs use the `ApplicationFiles` GridFS bucket and logos use `CompanyFiles`. Analytics reports a rolling 30-day application trend, per-posting application/shortlist/interview performance, and applicant pipeline statistics. The company dashboard summarizes total job posts, applications, active internships, pending interviews, and recent company activity. Notifications include application alerts, interview invitations/updates, and system events; unread counts are per account and alerts can be marked read. Account settings persist email and notification-category preferences, support password changes, and allow non-admin users to delete their account after password confirmation. Company deletion removes its postings, applications, interviews, notifications, activity, CVs, and logo; applier deletion removes their applications, interviews, notifications, and CVs.
Use a unique, private `JWT_SECRET` outside local development. The interface keeps role-aware dashboard navigation, notifications, settings, and logout available to all three roles.