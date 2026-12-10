# Production infrastructure (IONOS Cloud)

OpenTofu module for the production Cube, DNS zone and object storage buckets.
State is local (`terraform.tfstate`) and encrypted with AES-GCM. It stays out of git because the repository is public: back it up after every apply.
The passphrase is not in the repository.

## What it creates

| Part | Resources |
| --- | --- |
| Server | datacenter, public LAN, Cube (Basic Cube XS, Ubuntu, 2 GB swapfile), firewall rules 22/tcp, 80/tcp, 443/tcp, 443/udp |
| DNS | zone `abizeitbetrug.de` and all records (TTL 300) |
| Buckets | `abizeitbetrug-prod` and `abizeitbetrug-test` (eu-central-4), `abizeitbetrug-backup` (eu-central-3, restic) |
| Keys | one IONOS user and one S3 key per bucket, bucket policy allows only that user; the users get the S3 privilege from the group `s3-access` |

The apex and `www` A records point to the Cube.
`test` and `*.test` point to `edge_ip`.
Buckets have `prevent_destroy`, a full public access block and a policy for one user.
`abizeitbetrug-prod` has versioning on and deletes noncurrent versions after 30 days.

## Apply

```sh
export IONOS_TOKEN=...             # Cloud API token
export IONOS_S3_ACCESS_KEY=...     # admin object storage key (creates the buckets)
export IONOS_S3_SECRET_KEY=...
export TF_VAR_state_passphrase=... # at least 16 characters
export TF_VAR_edge_ip=...          # public IP of the OCI edge (test and *.test)

cd ops/tofu
tofu init
tofu plan -out=prod.tfplan
tofu apply prod.tfplan
```

Back up `terraform.tfstate` after every apply. Without it OpenTofu no longer knows its resources, and Ansible cannot deploy prod.
Read the outputs with `tofu output prod_ip`, `tofu output s3_endpoints` and `tofu output -json s3_buckets` (secret keys).

## Nameservers

After the first apply, open the IONOS domain panel for `abizeitbetrug.de` and set the nameservers to the values of `tofu output dns_nameservers`.
Until then the zone exists but is not used.

## Cost

About 60 EUR net from December 2026 to August 2027 (estimate, Basic Cube XS plus traffic and storage). Billing runs until the resources are removed.

## Notes

- Region `de/fra` is the default. If IONOS refuses Cubes there, set `location = "de/txl"`.
- The Cube image has no reserved IP block. The DHCP address can change if the Cube is recreated, and DNS follows it on the next apply.
- Local `*.tfvars` files and plan files are git-ignored.
