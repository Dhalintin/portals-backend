# PortaHive school websites

The display name is **PortaHive**. The requested domain is **portalhive.com** (including the extra “l”); both spellings are intentional here.

## What is included

- `portalhive.com`: PortaHive marketing site, pricing and school registration.
- `school-slug.portalhive.com`: that active school’s public website.
- Student, Parent, and Teacher & Staff sign-in links. Email/password, student admission-number and Google logins automatically use the school hostname; users never type a slug.
- School settings → Public site: welcome text, about, admissions, highlights, footer, gallery, social/WhatsApp links, section visibility, and website address.
- School settings → Branding: school logo and primary/highlight colours. Public site → Colours: heading, background, card, body/secondary text, border, header/sidebar and footer colours. Colour choices are also saved with the existing offline brand cache.
- School profile supplies the name, motto, contact details and address. No student, staff or private financial data is published on the school website.
- Settings writes require school settings permission. Public content is plain text; links/images allow HTTP(S), and colours must be six-digit hex values.
- Host-only auth cookies, signed offline grants containing the school slug, and backend checks bind school-host requests to the authenticated school. Editing another school by adding an organization ID is rejected.
- Existing cookie names, browser storage names and sync headers remain unchanged to preserve saved offline work and sessions. They are implementation identifiers, not visible branding.

## Database and deployment

1. Deploy backend code with the migration below before deploying the frontend that reads the new website fields:

   ```powershell
   npx prisma migrate deploy
   npx prisma generate
   npm run build
   ```

   Migration: `20261116120000_school_websites`. It adds website columns and does not remove existing school data. Do not use `prisma db push` against the shared database.

2. Render backend environment:

   ```text
   APP_NAME=PortaHive
   PORTAL_ROOT_DOMAIN=portalhive.com
   WEB_URL=https://portalhive.com
   CORS_ORIGINS=https://portalhive.com,https://www.portalhive.com
   ```

   Keep any existing localhost/staging origins you still use. Canonical HTTPS school subdomains are accepted automatically; unrelated domains, nested subdomains, nonstandard ports and lookalike suffixes are rejected. Paystack return URLs also support these school subdomains. Keep database, email and payment secrets unchanged.

3. Vercel frontend environment:

   ```text
   NEXT_PUBLIC_ROOT_DOMAIN=portalhive.com
   APP_ORIGIN=https://portalhive.com
   BACKEND_API_URL=https://YOUR-RENDER-SERVICE/api/v1
   OFFLINE_ACCESS_SECRET=KEEP-YOUR-EXISTING-SECRET
   ```

   `NEXT_PUBLIC_ROOT_DOMAIN` is a build-time value. Rebuild after changing it. School-host API requests validate their own browser origin rather than the platform’s root origin.

4. Add `portalhive.com`, `www.portalhive.com` and `*.portalhive.com` to the same frontend project. Redirect the optional `www` domain to the apex `portalhive.com`. Configure the registrar/DNS and wildcard TLS using the values Vercel provides. Code alone cannot register the domain or issue wildcard certificates. Follow https://vercel.com/docs/domains/working-with-nameservers . Changing nameservers requires preserving existing mail and other DNS records.

5. Google sign-in: authorize the actual HTTPS school origins in the Google OAuth web client, as well as the root/staging origins still used. Existing password sign-in does not require Google configuration. See https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid . A school origin not registered there cannot use the Google browser button; do not assume wildcard DNS also configures Google.

6. School owner/admin: open Settings → School profile, Branding and Public site; save the school details and content; open the website preview link. A school with no custom content still has working default school information and portal links.

## Local testing

Keep the local backend on port 4000. Open `http://localhost:3000` for the platform and `http://YOUR-SCHOOL-SLUG.localhost:3000` for a school (replace the port if your frontend uses another one). No production DNS change is needed. If the browser does not resolve `.localhost`, add that explicit hostname to the local hosts file pointing to 127.0.0.1. Do not set a development-school override when checking the platform homepage.

## Acceptance checks

- Root hostname shows PortaHive; school hostname shows only that school’s website/name/logo.
- Student, Parent and Staff links lead to the correct login and select the school automatically.
- Save school A’s website and confirm school B remains unchanged. Teachers/parents cannot edit school website settings.
- Invalid CSS colours, JavaScript links, unrecognized fields and reserved slugs such as `admin`, `api` or `www` are rejected.
- Hide About, Admissions, Gallery or Contact and verify the sections and corresponding menu links disappear.
- Check desktop and narrow mobile layouts, keyboard focus and readable colour choices.
- A session/offline grant issued for school A cannot open protected pages as school B.
- Changing a slug changes the school URL and breaks the old address; users on the old hostname must sign in on the new one. This release does not create alias redirects. Sync saved offline work before changing a school address: browser storage belongs to the old origin and does not transfer automatically.

No hosting settings, production school content, subscriptions or payment records are changed by this code update.

## Verification completed

- Production frontend build and TypeScript checks passed.
- 212 frontend tests, 69 backend regression tests, 153 full backend integration tests and 13 focused school/invitation integration tests passed.
- All migrations replayed in a fresh disposable PostgreSQL database and match the Prisma schema.
- An isolated production browser preview confirmed desktop and 375px layouts, long school names, student entry, school-owner sign-in, website headline/colour saves, independent school websites and the PortaHive platform landing page.
- Browser checks used fake school records and fake authentication. No real school content, payments, DNS or production database records were changed.


## Website themes

In Settings → Public site → Design, choose Heritage, Horizon or Folio. Preview uses your unsaved school content. Save website publishes it. Text, photos and school branding remain intact when switching. Colours that the school explicitly set override theme defaults; Restore default colours keeps the selected theme. Themes affect the public website only; the dashboard layout stays the same.

The selection is stored in the existing OrganizationSite.appearance JSON as `theme`. No additional migration is needed for themes (the original school-websites migration is still required). Deploy the backend validation change together with the frontend.

### Add another theme

1. Add an entry to frontend `src/lib/schoolWebsiteThemes.ts` with a permanent lowercase ID (maximum 40 characters), name, short description, layout identifier and default neutral colours. Do not rename an ID after schools have selected it.
2. Add scoped styles to `src/app/school-websites.css`, targeting `.school-website[data-layout=your-layout]` (or `[data-theme=your-id]`). Add a matching `.school-theme-swatch[data-layout=your-layout]` thumbnail. Keep styles scoped to avoid changing dashboards.
3. All themes use SchoolLanding's shared school content, section visibility, safe URLs and three portal entry links. If a layout needs different markup, extend that component using the registry's layout identifier. Never store arbitrary HTML, scripts, stylesheets or component paths in the database.
4. Check long school names, no photos, custom colours, hidden sections, keyboard navigation and 375px/desktop layouts. Add the theme to the registry regression test and browser preview check.

Unknown/removed IDs fall back to Heritage; school data is retained. Reverting the selection to an earlier ID restores that design. Preview does not save or navigate away to login; close it and Save website to publish.
