# Email Drafter

Portal where Microsoft 365 users set up ordered rules (fixed templates or AI
prompts) that create reply drafts in their Outlook Drafts folder. Nothing is
ever sent automatically.

- Entra / Exchange admin setup: [docs/setup/entra.md](docs/setup/entra.md)

## Develop

```sh
bun install
cp apps/web/.env.example apps/web/.env.local   # AUTH_DISABLED=true → signed in as DEV_USER_EMAIL
bun dev                                        # http://localhost:3000
bun test
bun run typecheck
```

With `AUTH_DISABLED=true` the portal skips login and acts as `DEV_USER_EMAIL`.
The server refuses to start if that flag is combined with `APP_STAGE=prod`.
With `TABLE_NAME` set the portal uses DynamoDB (your AWS credentials), the same
table the drafter reads. Without it, rules go to `apps/web/.data/` and the
drafter never sees them.

## Deploy the drafter

```sh
bun --filter @email-drafter/drafter build
cd infra && terraform plan            # review, then: terraform apply
terraform apply -var graph_dry_run=true    # log would-be drafts instead of creating them
```

The Graph secret is stored with the AWS CLI, not Terraform, so it stays out of state:
`aws secretsmanager put-secret-value --secret-id email-drafter/dev/graph --secret-string '{"tenantId":"…","clientId":"…","clientSecret":"…"}'`

## Self-test (sends no mail)

Needs an enabled rule whose subject filter contains `email drafter self-test`.

```sh
bun --env-file=apps/web/.env.local functions/drafter/scripts/self-test.ts seed     # fake email into the Inbox
# wait for the next 5-minute run, then:
bun --env-file=apps/web/.env.local functions/drafter/scripts/self-test.ts verify   # newest draft
```

## Layout

| Path | What |
|---|---|
| `apps/web` | Next.js portal |
| `packages/core` | Rules engine, Graph client, prompt builder, DynamoDB store — shared by portal and drafter |
| `functions/drafter` | Scheduled Lambda: poll inboxes → rules → template or Bedrock → reply draft |
| `infra` | Terraform, ap-southeast-2. Run `terraform plan` and get sign-off before any `apply`. |

## Configuration

| Variable | Where | Purpose |
|---|---|---|
| `AUTH_DISABLED` | portal | Bypass login in local dev. Refused when `APP_STAGE=prod`. |
| `DEV_USER_EMAIL` | portal | Identity used when auth is bypassed (default `you@example.com`). |
| `APP_STAGE` | portal | `dev` or `prod`. |
| `TABLE_NAME` | portal, drafter | DynamoDB table; unset uses local JSON files. |
| `AWS_REGION` | portal, drafter | AWS region. |

Terraform variables (`infra/main.tf`): `stage`, `aws_region`, `graph_dry_run`,
`bedrock_inference_profile_prefix` and `bedrock_model_regions` (which Bedrock
inference profile and regions the drafter may call).
Mailbox access is per-mailbox in the store: a user sees their own mailbox plus any
mailbox where they are listed as a manager.

## Licence

MIT, see [LICENSE](LICENSE).
