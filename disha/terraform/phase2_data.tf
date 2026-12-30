# Phase 2 — Data plane. Gated by var.enable_data_plane.
# PREREQUISITE (docs/rds-extension-spike.md): migrations install pgvector and
# PostGIS into a custom `extensions` schema. Prove on empty RDS PG16 first.

resource "aws_db_parameter_group" "main" {
  count  = local.data_enabled ? 1 : 0
  name   = "${local.name}-pg16"
  family = "postgres16"
  parameter {
    name  = "rds.force_ssl"
    value = "1" # Protect credentials/evidence in transit; web sets DISHA_DATABASE_SSL=true
  }
}

resource "aws_db_instance" "main" {
  count                   = local.data_enabled ? 1 : 0
  identifier              = "${local.name}-pg"
  engine                  = "postgres"
  engine_version          = "16"
  instance_class          = var.rds_instance_class
  allocated_storage       = var.rds_allocated_storage_gb
  storage_type            = "gp3"
  storage_encrypted       = true
  kms_key_id              = aws_kms_key.main.arn
  db_name                 = "disha"
  username                = "disha"
  password                = random_password.db.result
  parameter_group_name    = aws_db_parameter_group.main[0].name
  db_subnet_group_name    = aws_db_subnet_group.main.name
  vpc_security_group_ids  = [aws_security_group.data[0].id]
  multi_az                = var.rds_multi_az
  publicly_accessible     = false
  backup_retention_period = 7
  deletion_protection     = var.environment == "production"
  skip_final_snapshot     = var.environment != "production"
  tags                    = { Name = "${local.name}-pg" }
}

resource "aws_elasticache_subnet_group" "main" {
  count      = local.data_enabled ? 1 : 0
  name       = "${local.name}-redis"
  subnet_ids = aws_subnet.data[*].id
}

resource "aws_elasticache_replication_group" "main" {
  count                      = local.data_enabled ? 1 : 0
  replication_group_id       = "${local.name}-redis"
  description                = "${local.name} Redis (rate-limit/session/cache)"
  engine                     = "redis"
  engine_version             = "7.0"
  node_type                  = var.redis_node_type
  num_cache_clusters         = var.rds_multi_az ? 2 : 1
  automatic_failover_enabled = var.rds_multi_az
  port                       = 6379
  subnet_group_name          = aws_elasticache_subnet_group.main[0].name
  security_group_ids         = [aws_security_group.data[0].id]
  auth_token                 = local.redis_token
  transit_encryption_enabled = true
  at_rest_encryption_enabled = true
  kms_key_id                 = aws_kms_key.main.arn
  snapshot_retention_limit   = 1
}

# EFS — interim shared storage (registered tech debt, ADR-4 in phase0 doc):
# brain SQLite (/data), web workspace, embeddings model cache (/models).
resource "aws_efs_file_system" "main" {
  count           = local.data_enabled ? 1 : 0
  creation_token  = local.name
  encrypted       = true
  kms_key_id      = aws_kms_key.main.arn
  throughput_mode = "elastic"
  tags            = { Name = "${local.name}-efs" }
}

resource "aws_efs_mount_target" "main" {
  count           = local.data_enabled ? var.az_count : 0
  file_system_id  = aws_efs_file_system.main[0].id
  subnet_id       = aws_subnet.private[count.index].id
  security_groups = [aws_security_group.data[0].id]
}

# S3: app objects (uploads/exports) + backups (separate bucket, locked down).
resource "aws_s3_bucket" "app" {
  count  = local.data_enabled ? 1 : 0
  bucket = "${local.name}-app-${data.aws_caller_identity.current.account_id}"
  tags   = { Name = "${local.name}-app" }
}

resource "aws_s3_bucket" "backups" {
  count  = local.data_enabled ? 1 : 0
  bucket = "${local.name}-backups-${data.aws_caller_identity.current.account_id}"
  tags   = { Name = "${local.name}-backups" }
}

data "aws_caller_identity" "current" {}

resource "aws_s3_bucket_versioning" "app" {
  count  = local.data_enabled ? 1 : 0
  bucket = aws_s3_bucket.app[0].id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_versioning" "backups" {
  count  = local.data_enabled ? 1 : 0
  bucket = aws_s3_bucket.backups[0].id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "app" {
  count  = local.data_enabled ? 1 : 0
  bucket = aws_s3_bucket.app[0].id
  rule {
    apply_server_side_encryption_by_default {
      kms_master_key_id = aws_kms_key.main.arn
      sse_algorithm     = "aws:kms"
    }
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "backups" {
  count  = local.data_enabled ? 1 : 0
  bucket = aws_s3_bucket.backups[0].id
  rule {
    apply_server_side_encryption_by_default {
      kms_master_key_id = aws_kms_key.main.arn
      sse_algorithm     = "aws:kms"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "app" {
  count                   = local.data_enabled ? 1 : 0
  bucket                  = aws_s3_bucket.app[0].id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_public_access_block" "backups" {
  count                   = local.data_enabled ? 1 : 0
  bucket                  = aws_s3_bucket.backups[0].id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
