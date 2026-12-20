This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Test site vs. production

| Branch    | Deploys to                                   | Who sees it                  |
| --------- | -------------------------------------------- | ---------------------------- |
| `staging` | TEST — https://discountpeptides.vercel.app/   | Us + the client, for approval |
| `main`    | PRODUCTION — https://www.discountspeptides.com/ (and discountspeptides.com) | Everyone |

Day to day:

1. Work on `staging` (or a feature branch merged into `staging`) and `git push origin staging`.
   Vercel builds it and the test site updates. Production does not change.
2. When the client approves, promote the same commits to production:
   `git checkout main && git merge --ff-only staging && git push origin main`
   (or open a pull request from `staging` into `main` and merge it).
3. Never push unapproved work straight to `main`: every push to `main` goes live.

One-time Vercel setting this relies on (Project → Settings → Domains): `discountpeptides.vercel.app`
is connected to the Git branch `staging`, while `www.discountspeptides.com` / `discountspeptides.com`
stay on the production branch `main`. Until that is set, `staging` pushes still build as Preview
deployments (see the Deployments tab) but the test domain keeps showing production.

## Purity, origin & COA module

- `data/vendor_audit.json` — origin tier, COA status, labs and purity range for every vendor (the 68-vendor audit).
- `templates/shared/purity-origin.{js,css}` — origin badges, 95–100% purity bars, the COA dossier drawer and the
  COA upload simulator. `lib/legacy-page.ts` injects them into every legacy page ahead of the page's own scripts.
- `/origin-coa-guide` (`templates/origin-coa-guide.html`) — the public Origin & COA Verification Guide.
- The upload simulator stores submissions in the visitor's own browser (localStorage) only; nothing is uploaded.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
