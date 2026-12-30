# Phase 2: + data plane (RDS, Redis, EFS, S3). Only after RDS spike passes.
environment          = "staging"
enable_data_plane    = true
enable_compute_plane = false
enable_workers       = false
enable_waf           = false
