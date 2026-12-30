# Phase 5: production hardening (WAF on, backups/deletion-protection via environment=production in tfvars).
environment          = "production"
enable_data_plane    = true
enable_compute_plane = true
enable_workers       = true
enable_waf           = true
worker_desired_count = 1
