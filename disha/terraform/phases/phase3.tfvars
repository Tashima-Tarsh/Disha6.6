# Phase 3: + ECS core services + ALB edge. Images must exist in ECR first.
environment          = "staging"
enable_data_plane    = true
enable_compute_plane = true
enable_workers       = false
enable_waf           = false
