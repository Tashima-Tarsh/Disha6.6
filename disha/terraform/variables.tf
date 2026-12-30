variable "region" {
  description = "AWS region. ap-south-1 (Mumbai): Indian public-source data + Meri Pehchan auth."
  type        = string
  default     = "ap-south-1"
}

variable "environment" {
  description = "Deployment environment name (staging|production)."
  type        = string
  default     = "staging"
}

variable "project" {
  type    = string
  default = "disha"
}

# ---- Phase gates ------------------------------------------------------------
variable "enable_data_plane" {
  description = "Phase 2: RDS, ElastiCache, EFS, S3 data resources."
  type        = bool
  default     = false
}

variable "enable_compute_plane" {
  description = "Phase 3: ECS cluster, core services, ALB/ACM/Route53 edge."
  type        = bool
  default     = false
}

variable "enable_workers" {
  description = "Phase 4: astra6 workers + dynamic-worker + openosint. Services stay at desired_count 0 until per-tool approval."
  type        = bool
  default     = false
}

variable "enable_waf" {
  description = "Phase 5: WAF ACL on the ALB."
  type        = bool
  default     = false
}

# ---- Network (phase 1) --------------------------------------------------------
variable "vpc_cidr" {
  type    = string
  default = "10.40.0.0/16"
}

variable "az_count" {
  description = "Number of AZs to spread subnets across (2 minimum for RDS Multi-AZ + ALB)."
  type        = number
  default     = 2
}

variable "single_nat_gateway" {
  description = "Cost lever: one NAT for all private subnets (staging). Set false for production HA."
  type        = bool
  default     = true
}

# ---- Edge (phase 3) -----------------------------------------------------------
variable "domain_name" {
  description = "Public domain, e.g. disha.example.com. Empty = HTTP-only listener (staging before DNS exists)."
  type        = string
  default     = ""
}

variable "route53_zone_id" {
  description = "Route53 hosted zone ID for domain_name. Empty = skip DNS record (certificate still requested via DNS challenge only when set)."
  type        = string
  default     = ""
}

# ---- Images (built upstream, pushed to ECR by GitHub Actions) -----------------
variable "image_tag" {
  description = "Immutable image tag to deploy (git SHA). Never deploy 'latest'."
  type        = string
  default     = "latest"
}

# ---- Data plane (phase 2) ------------------------------------------------------
variable "rds_instance_class" {
  type    = string
  default = "db.r6g.large"
}

variable "rds_allocated_storage_gb" {
  type    = number
  default = 100
}

variable "rds_multi_az" {
  type    = bool
  default = true
}

variable "redis_node_type" {
  type    = string
  default = "cache.t4g.small"
}

variable "redis_auth_token" {
  description = "ElastiCache auth token (>=16 chars). Prefer generated value: set empty to auto-generate into Secrets Manager."
  type        = string
  default     = ""
  sensitive   = true
}

# ---- Secrets --------------------------------------------------------------------
# Values are injected at apply time from terraform.tfvars (git-ignored) or CI.
# See terraform.tfvars.example. Long-lived app secrets live in Secrets Manager;
# generated DB/Redis credentials are created by Terraform (random_password).
variable "app_secrets" {
  description = "Map of secret name -> value to seed in Secrets Manager (phase 1). Empty values are skipped."
  type        = map(string)
  default     = {}
  sensitive   = true
}

# ---- Compute sizing (phase 3/4) --------------------------------------------------
variable "web_cpu" {
  type    = number
  default = 1024
}
variable "web_memory" {
  type    = number
  default = 2048
}
variable "web_desired_count" {
  type    = number
  default = 2
}

variable "brain_cpu" {
  type    = number
  default = 512
}
variable "brain_memory" {
  type    = number
  default = 1024
}

variable "osint_cpu" {
  type    = number
  default = 512
}
variable "osint_memory" {
  type    = number
  default = 1024
}

variable "embeddings_cpu" {
  type    = number
  default = 1024
}
variable "embeddings_memory" {
  type    = number
  default = 2048
}

variable "worker_desired_count" {
  description = "Phase 4 gate: keep 0 until each tool is approved individually."
  type        = number
  default     = 0
}
