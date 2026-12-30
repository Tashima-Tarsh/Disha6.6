# Phase 1: network + platform only (VPC, ECR, IAM, KMS, Secrets, log groups).
environment          = "staging"
enable_data_plane    = false
enable_compute_plane = false
enable_workers       = false
enable_waf           = false
