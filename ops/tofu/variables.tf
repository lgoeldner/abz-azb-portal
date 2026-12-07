variable "state_passphrase" {
  type        = string
  sensitive   = true
  description = "Passphrase for the OpenTofu state encryption. Set with TF_VAR_state_passphrase."

  validation {
    condition     = length(var.state_passphrase) >= 16
    error_message = "state_passphrase must have at least 16 characters."
  }
}

variable "server_expires_on" {
  type        = string
  description = "Date (YYYY-MM-DD) from which the Cube, datacenter, LAN and firewall no longer exist."

  validation {
    condition     = can(regex("^\\d{4}-\\d{2}-\\d{2}$", var.server_expires_on)) && can(timecmp("${var.server_expires_on}T00:00:00Z", "2000-01-01T00:00:00Z"))
    error_message = "server_expires_on must be a valid date in the format YYYY-MM-DD."
  }
}

variable "dns_expires_on" {
  type        = string
  description = "Date (YYYY-MM-DD) from which the DNS zone and its records no longer exist."

  validation {
    condition     = can(regex("^\\d{4}-\\d{2}-\\d{2}$", var.dns_expires_on)) && can(timecmp("${var.dns_expires_on}T00:00:00Z", "2000-01-01T00:00:00Z"))
    error_message = "dns_expires_on must be a valid date in the format YYYY-MM-DD."
  }
}

variable "location" {
  type        = string
  default     = "de/fra" # Fall back to de/txl if Cubes are refused here.
  description = "IONOS location of the datacenter."
}

variable "ssh_key_path" {
  type        = string
  default     = "~/.ssh/id_ed25519.pub"
  description = "Public SSH key injected into the Cube."
}

variable "edge_ip" {
  type        = string
  default     = "92.5.178.193"
  description = "Public IP of the test server. test.abizeitbetrug.de and *.test point here."
}

variable "s3_user_email_domain" {
  type        = string
  default     = "abizeitbetrug.de"
  description = "Domain for the e-mail addresses of the IONOS users that own the bucket keys."
}
