# Production infrastructure (IONOS Cloud)

OpenTofu module for the production Cube, DNS zone and object storage buckets.
State is local (`terraform.tfstate`), encrypted with AES-GCM and committed to git.
The passphrase is not in the repository.

## What it creates

| Part | Resources | Ends at |
| --- | --- | --- |
| Server | datacenter, public LAN, Cube (Basic Cube XS, Ubuntu, 2 GB swapfile), firewall rules 22/tcp, 80/tcp, 443/tcp, 443/udp | `server_expires_on` |
| DNS | zone `abizeitbetrug.de` and all records (TTL 300) | `dns_expires_on` |
| Buckets | `abizeitbetrug-prod` and `abizeitbetrug-test` (eu-central-4), `abizeitbetrug-backup` (eu-central-3, restic) | never |
| Keys | one IONOS user and one S3 key per bucket, bucket policy allows only that user | never |

The apex and `www` A records point to the Cube and exist only while both the server and the DNS are on.
`test` and `*.test` point to `edge_ip`.
Buckets have `prevent_destroy`, a full public access block and a policy for one user.
`abizeitbetrug-prod` has versioning on and deletes noncurrent versions after 30 days.

## Apply

```sh
export IONOS_TOKEN=...             # Cloud API token
export IONOS_S3_ACCESS_KEY=...     # admin object storage key (creates the buckets)
export IONOS_S3_SECRET_KEY=...
export TF_VAR_state_passphrase=... # at least 16 characters

cd ops/tofu
tofu init
tofu plan -out=prod.tfplan
tofu apply prod.tfplan
```

Commit `terraform.tfstate` after every apply.
Read the outputs with `tofu output prod_ip`, `tofu output s3_endpoints` and `tofu output -json s3_buckets` (secret keys).

## Nameservers

After the first apply, open the IONOS domain panel for `abizeitbetrug.de` and set the nameservers to the values of `tofu output dns_nameservers`.
Until then the zone exists but is not used.

## Extend or end

Edit the dates in `expiry.auto.tfvars` and apply.
The resources exist while the plan time is before `<date>T00:00:00Z`.
Past the date, the next apply deletes them.

The daily GitHub workflow `.github/workflows/infra-expiry.yaml` reminds from 14 days before each date.
At the date it takes a final database backup, then deletes only the Cube, datacenter, LAN, firewall rules and DNS zone and records.
Buckets, users and keys stay.

If you apply again with a later date, you get an empty Cube.
Restore from the backup bucket as described in `ops/README.md`.
The new Cube has a new host key: update `PROD_SSH_KNOWN_HOSTS` (and `PROD_SSH_HOST` if it is an IP) in the GitHub `production` environment before the next push to `main` deploys.

## Cost

About 60 EUR net until the end of August 2027 (estimate, Basic Cube XS plus traffic and storage).

## Notes

- Region `de/fra` is the default. If IONOS refuses Cubes there, set `location = "de/txl"`.
- The Cube image has no reserved IP block. The DHCP address can change if the Cube is recreated, and DNS follows it on the next apply.
- Local `*.tfvars` files and plan files are git-ignored. `expiry.auto.tfvars` is tracked.
