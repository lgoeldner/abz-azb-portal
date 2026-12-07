output "prod_ip" {
  description = "Public IP of the Cube. null while the server does not exist."
  value       = local.server_on ? ionoscloud_cube_server.prod[0].primary_ip : null
}

output "dns_nameservers" {
  description = "Nameservers to set in the IONOS domain panel. null while the zone does not exist."
  value       = local.dns_on ? ionoscloud_dns_zone.main[0].nameservers : null
}

output "s3_endpoints" {
  value = {
    "eu-central-4" = "https://s3.eu-central-4.ionoscloud.com"
    "eu-central-3" = "https://s3.eu-central-3.ionoscloud.com"
  }
}

output "s3_buckets" {
  description = "Bucket name, region and credentials per bucket."
  sensitive   = true
  value = {
    for k, b in local.buckets : k => {
      bucket     = b.name
      region     = b.region
      endpoint   = "https://s3.${b.region}.ionoscloud.com"
      access_key = ionoscloud_s3_key.s3[k].id
      secret_key = ionoscloud_s3_key.s3[k].secret_key
    }
  }
}
