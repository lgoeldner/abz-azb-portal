terraform {
  required_version = ">= 1.8.0"

  required_providers {
    ionoscloud = {
      source  = "ionos-cloud/ionoscloud"
      version = ">= 6.7.30"
    }
    random = {
      source  = "hashicorp/random"
      version = ">= 3.6.0"
    }
  }

  # State and plan files are encrypted. The state is not committed: the repository is public.
  encryption {
    key_provider "pbkdf2" "state" {
      passphrase = var.state_passphrase
    }

    method "aes_gcm" "state" {
      keys = key_provider.pbkdf2.state
    }

    state {
      method   = method.aes_gcm.state
      enforced = true
    }

    plan {
      method   = method.aes_gcm.state
      enforced = true
    }
  }
}

# Credentials come from the environment:
#   IONOS_TOKEN                               (Cloud API: Cube, DNS, users)
#   IONOS_S3_ACCESS_KEY / IONOS_S3_SECRET_KEY (admin key, creates buckets)
provider "ionoscloud" {}

# Object Storage needs one provider per region.
provider "ionoscloud" {
  alias     = "eu4"
  s3_region = "eu-central-4"
}

provider "ionoscloud" {
  alias     = "eu3"
  s3_region = "eu-central-3"
}
