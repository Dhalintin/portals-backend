# School logo and website image uploads

Schools can choose files directly in Settings → Branding (logo) and Settings → Public site → Photos (main photo and gallery). Each successful upload saves the image and its URL automatically. Users do not need to host images themselves or paste URLs. Replacing/removing an image also saves immediately. Photo descriptions and other website edits still use Save website.

## Choose Supabase or MongoDB

The frontend and school upload controls are the same for both. Set `IMAGE_STORAGE_PROVIDER=supabase` (the default) or `IMAGE_STORAGE_PROVIDER=mongodb`, then restart/redeploy the backend. No PostgreSQL migration is needed. Run `npm ci` after pulling: Sharp and the official MongoDB driver are backend dependencies.

For **Supabase**, use the setup above. For **MongoDB**, create a database user with read/write access only to the dedicated image database, allow your backend to connect, and configure:

```dotenv
IMAGE_STORAGE_PROVIDER=mongodb
IMAGE_MONGODB_URI=mongodb+srv://USER:ENCODED_PASSWORD@CLUSTER/
IMAGE_MONGODB_DATABASE=portahive_images
IMAGE_PUBLIC_BASE_URL=https://YOUR-BACKEND.onrender.com
```

Locally, `IMAGE_PUBLIC_BASE_URL=http://localhost:4000` is allowed. Local image links are only accessible on that computer; use the deployed backend origin for images shared with staging. Never use a frontend origin here. The backend creates a `school_images` collection on first upload. Compressed image bytes (maximum 1 MB each) are stored as BSON binary, not base64 strings; school data stays in PostgreSQL. Images are served publicly by the backend with immutable caching and a content hash. Official driver reference: https://www.mongodb.com/docs/drivers/node/current/data-formats/bson/

Switching providers affects **new uploads only**. Existing Supabase links keep loading directly; existing MongoDB links keep loading through the public backend route even when Supabase is selected. Retain the old provider's credentials, database/bucket, and stable public backend URL while its images are still referenced. Cleanup recognises both providers independently of the active upload provider. Changing a backend hostname, MongoDB database, Supabase project or bucket requires migrating old files/links first; changing this setting does not copy them automatically.

MongoDB images pass through your backend, so backend availability and bandwidth matter. No cheaper-provider guarantee is made: compare your actual storage and transfer usage. User profile avatars retain their existing implementation; this setting controls school logos and website pictures only.

After deployment, test upload, replace, remove and public viewing once against your chosen real provider. Automated storage tests use substitutes and do not connect to your accounts.


## Supabase setup

1. In your Supabase project, copy the **Project URL**, for example `https://YOUR_PROJECT_REF.supabase.co`. This is not the PostgreSQL DATABASE_URL.
2. In **Settings → API Keys**, create/copy a server **secret key** (`sb_secret_...`). A legacy `service_role` key is also supported. Do not use an anon/publishable key or your database password.
3. Add these variables to the backend `.env` and your Render backend service Environment:

```dotenv
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SECRET_KEY=sb_secret_REPLACE_WITH_YOUR_BACKEND_KEY
SUPABASE_SCHOOL_IMAGES_BUCKET=school-images
```

If using the legacy JWT service-role key, set `SUPABASE_SERVICE_ROLE_KEY` instead of `SUPABASE_SECRET_KEY`. Configure only the appropriate backend key. Never put either secret in frontend variables, NEXT_PUBLIC_ variables, source control or school settings.

4. Install the backend lockfile dependencies (`npm ci`), build and restart/redeploy the backend. Deploy the updated frontend too. Sharp and the MongoDB driver are backend dependencies. No database migration or frontend Supabase SDK/key is needed.
5. Upload a logo from a school owner/admin account. The backend creates the public `school-images` bucket automatically on first upload, restricting it to WebP images up to 1 MB. If you create it manually, enable Public and allow `image/webp`, with a limit of at least 1 MB. An existing private bucket is deliberately not made public automatically; use a dedicated public bucket for website assets.

No anonymous browser upload policy is needed: the browser uploads through PortaHive's own authenticated API. Keep unrestricted INSERT/UPDATE/DELETE policies disabled. The backend enforces school membership and settings permissions before using the privileged storage key.

Supabase key documentation: https://supabase.com/docs/guides/getting-started/api-keys
Bucket access models: https://supabase.com/docs/guides/storage/buckets/fundamentals

## School user flow

- **Logo:** Settings → Branding → Upload image → choose a picture. The logo saves and updates the school identity automatically. Unsaved colour edits stay in the form.
- **Main photo:** Settings → Public site → Photos → Upload image. It saves automatically and appears in the website's selected theme.
- **Gallery:** Add photos → select one or several images. Each successful photo saves automatically. The gallery allows 12 photos.
- **Replace:** Replace image → choose the new file. It replaces that image rather than adding another gallery entry.
- **Remove:** Remove image → confirm. The image is unpublished; unused storage objects owned by that school are cleaned up. Referenced images are retained so another website reference is not broken.
- **Descriptions:** edit Photo description, then Save website.

Uploads require an internet connection and are not queued offline. If a multiple-file upload stops, the message tells the user how many photos saved. Photos already uploaded remain visible; retry only the remaining files.

## Limits and security

Original files: JPEG, PNG or WebP, up to 10 MB. The browser preserves the aspect ratio, prepares a maximum 640px logo or 1920px website photo, and compresses it before sending it to the server. Transparent logos remain transparent. Animated images, SVG, HTML and other formats are rejected.

The backend checks the actual decoded image, not its file extension. It re-encodes to WebP, strips metadata, limits request size, decoded dimensions and processing concurrency, and saves a unique filename under the authenticated school's organization ID. The client cannot select a different organization or arbitrary storage path. Uploads require settings:write, and per-user rate limits apply.

These images are public website assets. Only upload photos intended for school website visitors; do not use this bucket for private student documents or receipts. Supabase public buckets allow public downloads, but writes remain privileged. Replacements get new URLs to avoid old cached images. Already cached copies can remain on visitor devices until cache expiry.

Storage cleanup is best effort after publishing updates. If a storage/network error prevents cleanup, the website change remains saved, and the backend logs an unused-image cleanup warning for the affected school. Monitor bucket usage and retry cleanup operationally rather than deleting referenced files. Storage use/egress is billed or limited according to your Supabase plan.

## Troubleshooting

- Image uploads not configured: check the backend SUPABASE_URL and secret/service-role key, then restart it.
- Image bucket must be public: use a dedicated public website image bucket; do not make a private document bucket public.
- Could not upload: inspect backend/storage status and the key's project. The database and Storage project settings are independent.
- This image changed: another update replaced it. Reload settings before replacing/removing it again.
- Gallery full: remove a photo before adding more.
- Image processing busy / too many image changes: wait briefly and retry.
- Original larger than 10 MB or unsupported format (including HEIC): export a JPEG, PNG or WebP copy and choose that file.

Automated tests use fake Storage responses and temporary PostgreSQL. Complete one real staging upload with your configured Supabase project before enabling this for schools.



## Image uploads succeed but previews are broken

If MongoDB contains images but the browser receives JSON `404 Route not found`, the configured image-serving backend has not deployed the public image route. This is not a base64 or WebP conversion problem. Deploy the updated backend, then check the public image again. Keep IMAGE_PUBLIC_BASE_URL pointing to a stable deployed backend for shared images.

The frontend now renders MongoDB school images through `/api/school-images/...`, using its own BACKEND_API_URL (port 4000 in local development). This keeps local previews on the local backend even when the saved original image link points to staging. The proxy accepts only school/image UUID paths, forwards no user credentials, and preserves browser caching and ETags. Supabase links continue to load directly. Replacements use new URLs, so the browser can retain unchanged pictures locally without hiding new uploads. No stored image URLs need rewriting and no re-upload is needed for already valid images.
