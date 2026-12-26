# Shivjyot Mitra Mandal Tawarewadi Accounts

A separate public tournament accounts site with a private management page. Each folder has Collections (money received) and Expenses (money spent) tables, totals, dates, descriptions and photo previews. Admin can create folders and save one name or up to 100 names/items together. Each row has its own amount, with an option to apply one amount to all. A batch shares its date, optional description and optional photo.

## Setup with the existing Supabase project

1. Open the same Supabase project used by cricket. Run `supabase.sql` in SQL Editor. It creates the new `smmt_folders` and `smmt_entries` tables and the public `smmt-accounts-photos` bucket. It does not modify cricket tables.
2. In Supabase Authentication → Users, create a dedicated admin user with an email and password. Confirm the user in the dashboard. This email is used by the server; visitors sign in with the admin name, secret code and password.
3. Create a separate Vercel project from the same Git repository. Put this folder in the repository as `shivjyot-accounts/`, alongside the existing app, and select `shivjyot-accounts` as the new project's Root Directory. Keep the cricket project's settings and files as they are.
4. Set the following environment variables in the new Vercel project. Use the values from the same Supabase project.

   - `SUPABASE_URL` — project URL
   - `SUPABASE_ANON_KEY` — project's anon key
   - `SUPABASE_SERVICE_ROLE_KEY` — project's legacy service_role key, server only
   - `ADMIN_EMAIL` — email of the dedicated Supabase Auth user
   - `ADMIN_NAME` — name to enter on the login page
   - `ADMIN_SECRET_CODE` — code to enter on the login page

   Keep the service role key and admin code in Vercel environment variables. Never put them in browser code or commit them to Git.
5. Deploy the new project. Open its URL and choose Admin. Create a folder, select Collections or Expenses, enter a date and names, and save. Home displays the saved entries to everyone.

## Local development

Install Node.js 20 or later. Copy `.env.example` to `.env` and fill in the values. Run `npm run dev` and open http://localhost:3000. No package installation is needed. Run `npm test` for the mocked API test and `npm run build` to check required files.

## Notes

Photos are optional JPG, PNG or WEBP files up to 2 MB. Photos and account entries are public. A login session expires when the Supabase access token expires; sign in again to continue. This project creates entries and displays them. Editing, deleting, and spreadsheet export are not included.
