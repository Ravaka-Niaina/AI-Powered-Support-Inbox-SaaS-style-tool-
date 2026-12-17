# Support Inbox

Application root for the AI-powered support inbox. The Next.js app, shared
server infrastructure, background worker, database migrations, and tests live
under this directory. Root-level configuration files from
`docs/project-structure.txt` belong here as the project is implemented.

`npm install` downloads the local AI model (about 771 MB) into `models/` if it
is missing or incomplete. To skip the download in offline or non-AI
environments, set `SKIP_MODEL_DOWNLOAD=1`. Run `npm run model:download` to
download it later.
