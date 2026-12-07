locals {
  # plantimestamp() is the time of the plan, so a plain apply after the date
  # removes the compute and DNS resources.
  server_on = timecmp(plantimestamp(), "${var.server_expires_on}T00:00:00Z") < 0
  dns_on    = timecmp(plantimestamp(), "${var.dns_expires_on}T00:00:00Z") < 0

  domain = "abizeitbetrug.de"
}

# ---------------------------------------------------------------------------
# Compute (gated by server_expires_on)
# ---------------------------------------------------------------------------

data "ionoscloud_template" "cube" {
  name = "Basic Cube XS"
}

resource "ionoscloud_datacenter" "prod" {
  count    = local.server_on ? 1 : 0
  name     = "abizeitbetrug-prod"
  location = var.location
}

resource "ionoscloud_lan" "public" {
  count         = local.server_on ? 1 : 0
  datacenter_id = ionoscloud_datacenter.prod[0].id
  name          = "public"
  public        = true
}

resource "ionoscloud_cube_server" "prod" {
  count         = local.server_on ? 1 : 0
  name          = "abizeitbetrug-prod"
  datacenter_id = ionoscloud_datacenter.prod[0].id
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
    lan             = ionoscloud_lan.public[0].id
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
  for_each         = local.server_on ? local.firewall_rules : {}
  datacenter_id    = ionoscloud_datacenter.prod[0].id
  server_id        = ionoscloud_cube_server.prod[0].id
  nic_id           = ionoscloud_cube_server.prod[0].primary_nic
  name             = each.key
  protocol         = each.value.protocol
  port_range_start = each.value.port
  port_range_end   = each.value.port
  type             = "INGRESS"
}

# ---------------------------------------------------------------------------
# DNS (gated by dns_expires_on; A records for the Cube also by server_expires_on)
# ---------------------------------------------------------------------------

locals {
  cube_ip = local.server_on ? ionoscloud_cube_server.prod[0].primary_ip : null

  # Copied from the previous zone (verified 2026-12-07).
  dns_records = {
    test      = { name = "test", type = "A", content = var.edge_ip }
    test-wild = { name = "*.test", type = "A", content = var.edge_ip }

    mx00 = { name = "@", type = "MX", content = "mx00.ionos.de", priority = 10 }
    mx01 = { name = "@", type = "MX", content = "mx01.ionos.de", priority = 10 }

    spf   = { name = "@", type = "TXT", content = "v=spf1 include:_spf-eu.ionos.com ~all" }
    brevo = { name = "@", type = "TXT", content = "brevo-code:8c603d152cfba6d6177db7219b2ce488" }

    dmarc        = { name = "_dmarc", type = "CNAME", content = "dmarc.ionos.de" }
    brevo1       = { name = "brevo1._domainkey", type = "CNAME", content = "b1.abizeitbetrug-de.dkim.brevo.com" }
    brevo2       = { name = "brevo2._domainkey", type = "CNAME", content = "b2.abizeitbetrug-de.dkim.brevo.com" }
    ionos1       = { name = "s1-ionos._domainkey", type = "CNAME", content = "s1.dkim.ionos.com" }
    ionos2       = { name = "s2-ionos._domainkey", type = "CNAME", content = "s2.dkim.ionos.com" }
    autodiscover = { name = "autodiscover", type = "CNAME", content = "adsredir.ionos.info" }
  }

  # Only while the Cube exists; otherwise the names would point at a dead IP.
  dns_cube_records = local.server_on ? {
    apex = { name = "@", type = "A", content = local.cube_ip }
    www  = { name = "www", type = "A", content = local.cube_ip }
  } : {}
}

resource "ionoscloud_dns_zone" "main" {
  count       = local.dns_on ? 1 : 0
  name        = local.domain
  description = "Abizeitung portal"
}

resource "ionoscloud_dns_record" "main" {
  for_each = local.dns_on ? merge(local.dns_records, local.dns_cube_records) : {}
  zone_id  = ionoscloud_dns_zone.main[0].id
  name     = each.value.name
  type     = each.value.type
  content  = each.value.content
  priority = try(each.value.priority, null)
  ttl      = 300
}

# ---------------------------------------------------------------------------
# Object Storage (never gated by expiry)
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

resource "ionoscloud_s3_key" "s3" {
  for_each = local.buckets
  user_id  = ionoscloud_user.s3[each.key].id
  active   = true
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
      Principal = ["arn:aws:iam:::user/${ionoscloud_user.s3[each.key].s3_canonical_user_id}"]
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
      Principal = ["arn:aws:iam:::user/${ionoscloud_user.s3["backup"].s3_canonical_user_id}"]
    }]
  })

  depends_on = [ionoscloud_s3_bucket_public_access_block.backup]

  lifecycle {
    prevent_destroy = true
  }
}
