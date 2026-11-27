# Entra / Exchange setup (mailbox access)

> Example runbook (app `email-drafter-graph`, group `emaildrafter-mailboxes`, policy scoped to you@example.com). Use it for each stage and when enrolling more mailboxes. New policies can take an hour or more before Graph stops returning `403 … Blocked by tenant configured AppOnly AccessPolicy settings`.

One-off, needs a Global Admin (or Application Admin + Exchange Admin). Gates
phase 2. Portal login (Cognito ↔ Entra OIDC) is a separate registration done
in phase 4.

## 1. App registration

Entra admin centre → App registrations → New registration

- Name: `email-drafter-graph`
- Supported account types: **Single tenant**
- Redirect URI: none

Record the **Application (client) ID** and **Directory (tenant) ID**.

## 2. Permission + consent

API permissions → Add → Microsoft Graph → **Application permissions** →
`Mail.ReadWrite` → Add → **Grant admin consent**.

Do not add `Mail.Send` — the app only ever creates drafts.

## 3. Credential

Certificates & secrets → New client secret (12 months). Copy the **value**
now; it goes into AWS Secrets Manager via Terraform variables — never into
the repo or `.env` files that get committed.

## 4. Restrict the app to enrolled mailboxes

Without this step the app can read every mailbox in the tenant.

```powershell
Install-Module ExchangeOnlineManagement -Scope CurrentUser
Connect-ExchangeOnline -UserPrincipalName you@example.com

# Mail-enabled security group holding the mailboxes the drafter may touch
New-DistributionGroup -Name "Email Drafter Mailboxes" `
  -Alias emaildrafter-mailboxes -Type Security `
  -Members you@example.com

New-ApplicationAccessPolicy `
  -AppId <APPLICATION_CLIENT_ID> `
  -PolicyScopeGroupId emaildrafter-mailboxes@example.com `
  -AccessRight RestrictAccess `
  -Description "Email drafter: enrolled mailboxes only"

# Verify (policy changes can take ~30 min to apply)
Test-ApplicationAccessPolicy -AppId <APPLICATION_CLIENT_ID> -Identity you@example.com    # Granted
Test-ApplicationAccessPolicy -AppId <APPLICATION_CLIENT_ID> -Identity shared@example.com    # Denied
```

## 5. RBAC for Applications grant (same scope)

On 2026-09-21 Graph kept returning `403 … [RAOP] Blocked by tenant configured AppOnly AccessPolicy`
for about 2.5 hours after step 4, although `Test-ApplicationAccessPolicy` said `Granted`. Access
opened roughly 35 minutes after adding a policy scoped directly to the mailbox and 10 minutes after
adding this grant, so it is unclear which one did it. Both are in place and both are limited to the
same group.

```powershell
New-ServicePrincipal -AppId <APPLICATION_CLIENT_ID> -ObjectId <ENTERPRISE_APP_OBJECT_ID> -DisplayName email-drafter-graph
$dn = (Get-DistributionGroup -Identity emaildrafter-mailboxes).DistinguishedName
New-ManagementScope -Name "EmailDrafter-Mailboxes" -RecipientRestrictionFilter "MemberOfGroup -eq '$dn'"
New-ManagementRoleAssignment -App <APPLICATION_CLIENT_ID> -Role "Application Mail.ReadWrite" -CustomResourceScope "EmailDrafter-Mailboxes"
Test-ServicePrincipalAuthorization -Identity <APPLICATION_CLIENT_ID> -Resource you@example.com   # InScope True
```

## Enrolling another mailbox later

Two steps, both required — missing the first shows up as Graph `403
ErrorAccessDenied`:

1. `Add-DistributionGroupMember -Identity emaildrafter-mailboxes -Member <mailbox>`
2. In the portal, add the mailbox and assign its managers.

## Local env for phase 2

```
GRAPH_TENANT_ID=
GRAPH_CLIENT_ID=
GRAPH_CLIENT_SECRET=
```
