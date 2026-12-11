locals {
  domain = "abizeitbetrug.de"
}

# ---------------------------------------------------------------------------
# Compute
# ---------------------------------------------------------------------------

data "ionoscloud_template" "cube" {
  name = "Basic Cube XS"
}

resource "ionoscloud_datacenter" "prod" {
  name     = "abizeitbetrug-prod"
  location = var.location
}

resource "ionoscloud_lan" "public" {
  datacenter_id = ionoscloud_datacenter.prod.id
  name          = "public"
  public        = true
}

resource "ionoscloud_cube_server" "prod" {
  name          = "abizeitbetrug-prod"
  datacenter_id = ionoscloud_datacenter.prod.id
  template_uuid = data.ionoscloud_template.cube.id
  image_name    = "ubuntu:latest"
  ssh_key_path  = [pathexpand(var.ssh_key_path)]

  volume {
    name         = "system"
    licence_type = "LINUX"
    disk_type    = "DAS"
    user_data = base64encode(<<-EOT
      #cloud-config
      runcmd:
        - [sh, -c, "[ -e /swapfile ] || { fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile; }"]
        - [sh, -c, "swapon /swapfile || true"]
        - [sh, -c, "grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab"]
    EOT
    )
  }

  nic {
    lan             = ionoscloud_lan.public.id
    name            = "public"
    dhcp            = true
    firewall_active = true
  }
}

locals {
  firewall_rules = {
    ssh       = { protocol = "TCP", port = 22 }
    http      = { protocol = "TCP", port = 80 }
    https     = { protocol = "TCP", port = 443 }
    https-udp = { protocol = "UDP", port = 443 }
  }
}

resource "ionoscloud_firewall" "ingress" {
  for_each         = local.firewall_rules
  datacenter_id    = ionoscloud_datacenter.prod.id
  server_id        = ionoscloud_cube_server.prod.id
  nic_id           = ionoscloud_cube_server.prod.primary_nic
  name             = each.key
  protocol         = each.value.protocol
  port_range_start = each.value.port
  port_range_end   = each.value.port
  type             = "INGRESS"
}

# ---------------------------------------------------------------------------
# DNS
# ---------------------------------------------------------------------------

locals {
  cube_ip = ionoscloud_cube_server.prod.primary_ip

  # Copied from the previous zone (verified 2026-12-07).
  dns_records = {
    test      = { name = "test", type = "A", content = var.edge_ip }
    test-wild = { name = "*.test", type = "A", content = var.edge_ip }

    mx00 = { name = "", type = "MX", content = "mx00.ionos.de", priority = 10 }
    mx01 = { name = "", type = "MX", content = "mx01.ionos.de", priority = 10 }

    spf   = { name = "", type = "TXT", content = "v=spf1 include:_spf-eu.ionos.com ~all" }
    brevo = { name = "", type = "TXT", content = "brevo-code:8c603d152cfba6d6177db7219b2ce488" }

    dmarc = { name = "_dmarc", type = "TXT", content = "v=DMARC1; p=none; rua=mailto:rua@dmarc.brevo.com" }
    # Brevo branded domain: login mail links point at r.mail-test.
    brevo-link     = { name = "mail-test", type = "CNAME", content = "mail-test-abizeitbetrug-de.brand.brevosend.com" }
    brevo-link-r   = { name = "r.mail-test", type = "CNAME", content = "mail-test-abizeitbetrug-de.r.brand.brevosend.com" }
    brevo-link-img = { name = "img.mail-test", type = "CNAME", content = "mail-test-abizeitbetrug-de.img.brand.brevosend.com" }
    brevo1         = { name = "brevo1._domainkey", type = "CNAME", content = "b1.abizeitbetrug-de.dkim.brevo.com" }
    brevo2         = { name = "brevo2._domainkey", type = "CNAME", content = "b2.abizeitbetrug-de.dkim.brevo.com" }
    ionos1         = { name = "s1-ionos._domainkey", type = "CNAME", content = "s1.dkim.ionos.com" }
    ionos2         = { name = "s2-ionos._domainkey", type = "CNAME", content = "s2.dkim.ionos.com" }
    autodiscover   = { name = "autodiscover", type = "CNAME", content = "adsredir.ionos.info" }
  }

  dns_cube_records = {
    apex = { name = "", type = "A", content = local.cube_ip }
    www  = { name = "www", type = "A", content = local.cube_ip }
  }
}

resource "ionoscloud_dns_zone" "main" {
  name        = local.domain
  description = "Abizeitung portal"
}

resource "ionoscloud_dns_record" "main" {
  for_each = merge(local.dns_records, local.dns_cube_records)
  zone_id  = ionoscloud_dns_zone.main.id
  name     = each.value.name
  type     = each.value.type
  content  = each.value.content
  priority = try(each.value.priority, null)
  ttl      = 300
}

# ---------------------------------------------------------------------------
# Object Storage
# ---------------------------------------------------------------------------

locals {
  # One IONOS user and one key per bucket, so a leaked key reaches one bucket only.
  buckets = {
    prod   = { name = "abizeitbetrug-prod", region = "eu-central-4" }
    test   = { name = "abizeitbetrug-test", region = "eu-central-4" }
    backup = { name = "abizeitbetrug-backup", region = "eu-central-3" }
  }
  eu4_buckets = { for k, b in local.buckets : k => b if b.region == "eu-central-4" }
}

resource "random_password" "s3_user" {
  for_each         = local.buckets
  length           = 32
  special          = true
  override_special = "!#$%&*()-_=+[]{}<>:?"
  min_lower        = 1
  min_upper        = 1
  min_numeric      = 1
  min_special      = 1
}

resource "ionoscloud_user" "s3" {
  for_each       = local.buckets
  first_name     = "s3"
  last_name      = each.key
  email          = "s3-${each.key}@${var.s3_user_email_domain}"
  password       = random_password.s3_user[each.key].result
  administrator  = false
  force_sec_auth = false
  active         = true
}

# S3 keys need the S3 privilege, which comes from a group.
resource "ionoscloud_group" "s3" {
  name         = "s3-access"
  s3_privilege = true
  user_ids     = [for u in ionoscloud_user.s3 : u.id]
}

resource "ionoscloud_s3_key" "s3" {
  for_each   = local.buckets
  user_id    = ionoscloud_user.s3[each.key].id
  active     = true
  depends_on = [ionoscloud_group.s3]
}

# eu-central-3 and eu-central-4 buckets are contract-owned: policies name users as
# <contract number>:<user id>, not by canonical user ID.
data "ionoscloud_contracts" "this" {}

locals {
  s3_principals = {
    for k, u in ionoscloud_user.s3 :
    k => "arn:aws:iam:::user/${data.ionoscloud_contracts.this.contracts[0].contract_number}:${u.id}"
  }
}

# eu-central-4: prod and test

resource "ionoscloud_s3_bucket" "eu4" {
  provider = ionoscloud.eu4
  for_each = local.eu4_buckets
  name     = each.value.name
  region   = each.value.region

  lifecycle {
    prevent_destroy = true
  }
}

resource "ionoscloud_s3_bucket_public_access_block" "eu4" {
  provider                = ionoscloud.eu4
  for_each                = local.eu4_buckets
  bucket                  = ionoscloud_s3_bucket.eu4[each.key].name
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true

  lifecycle {
    prevent_destroy = true
  }
}

resource "ionoscloud_s3_bucket_policy" "eu4" {
  provider = ionoscloud.eu4
  for_each = local.eu4_buckets
  bucket   = ionoscloud_s3_bucket.eu4[each.key].name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid    = "OnlyBucketUser"
      Effect = "Allow"
      Action = [
        "s3:ListBucket",
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject",
        "s3:AbortMultipartUpload",
        "s3:ListMultipartUploadParts",
        "s3:GetBucketLocation",
      ]
      Resource = [
        "arn:aws:s3:::${each.value.name}",
        "arn:aws:s3:::${each.value.name}/*",
      ]
      Principal = { AWS = [local.s3_principals[each.key]] }
    }]
  })

  depends_on = [ionoscloud_s3_bucket_public_access_block.eu4]

  lifecycle {
    prevent_destroy = true
  }
}

# prod keeps old versions for 30 days.
resource "ionoscloud_s3_bucket_versioning" "prod" {
  provider = ionoscloud.eu4
  bucket   = ionoscloud_s3_bucket.eu4["prod"].name
  versioning_configuration {
    status = "Enabled"
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "ionoscloud_s3_bucket_lifecycle_configuration" "prod" {
  provider = ionoscloud.eu4
  bucket   = ionoscloud_s3_bucket.eu4["prod"].name
  rule {
    id     = "expire-noncurrent-versions"
    status = "Enabled"
    noncurrent_version_expiration {
      noncurrent_days = 30
    }
  }

  depends_on = [ionoscloud_s3_bucket_versioning.prod]

  lifecycle {
    prevent_destroy = true
  }
}

# eu-central-3: restic repository for database dumps

resource "ionoscloud_s3_bucket" "backup" {
  provider = ionoscloud.eu3
  name     = local.buckets.backup.name
  region   = local.buckets.backup.region

  lifecycle {
    prevent_destroy = true
  }
}

resource "ionoscloud_s3_bucket_public_access_block" "backup" {
  provider                = ionoscloud.eu3
  bucket                  = ionoscloud_s3_bucket.backup.name
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true

  lifecycle {
    prevent_destroy = true
  }
}

resource "ionoscloud_s3_bucket_policy" "backup" {
  provider = ionoscloud.eu3
  bucket   = ionoscloud_s3_bucket.backup.name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid    = "OnlyBucketUser"
      Effect = "Allow"
      Action = [
        "s3:ListBucket",
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject",
        "s3:AbortMultipartUpload",
        "s3:ListMultipartUploadParts",
        "s3:GetBucketLocation",
      ]
      Resource = [
        "arn:aws:s3:::${local.buckets.backup.name}",
        "arn:aws:s3:::${local.buckets.backup.name}/*",
      ]
      Principal = { AWS = [local.s3_principals["backup"]] }
    }]
  })

  depends_on = [ionoscloud_s3_bucket_public_access_block.backup]

  lifecycle {
    prevent_destroy = true
  }
}
