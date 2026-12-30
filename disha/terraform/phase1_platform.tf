# Phase 1 — Platform: KMS, ECR, IAM (per-service least privilege), Secrets, logs.

resource "aws_kms_key" "main" {
  description             = "${local.name} data encryption"
  deletion_window_in_days = 30
  enable_key_rotation     = true
}

resource "aws_kms_key_policy" "main" {
  key_id = aws_kms_key.main.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "Account administration"
        Effect    = "Allow"
        Principal = { AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root" }
        Action    = "kms:*"
        Resource  = "*"
      },
      {
        Sid       = "ECS execution decrypts injected secrets"
        Effect    = "Allow"
        Principal = { AWS = aws_iam_role.execution.arn }
        Action    = ["kms:Decrypt", "kms:DescribeKey"]
        Resource  = "*"
        Condition = {
          StringEquals = { "kms:ViaService" = "secretsmanager.${var.region}.amazonaws.com" }
        }
      },
      {
        Sid       = "CloudWatch Logs encryption"
        Effect    = "Allow"
        Principal = { Service = "logs.${var.region}.amazonaws.com" }
        Action    = ["kms:Encrypt", "kms:Decrypt", "kms:ReEncrypt*", "kms:GenerateDataKey*", "kms:DescribeKey"]
        Resource  = "*"
        Condition = {
          ArnLike = { "kms:EncryptionContext:aws:logs:arn" = "arn:aws:logs:${var.region}:${data.aws_caller_identity.current.account_id}:log-group:/ecs/${local.name}/*" }
        }
      },
      {
        Sid       = "ECR encryption"
        Effect    = "Allow"
        Principal = { Service = "ecr.amazonaws.com" }
        Action    = ["kms:Encrypt", "kms:Decrypt", "kms:ReEncrypt*", "kms:GenerateDataKey*", "kms:DescribeKey"]
        Resource  = "*"
      }
    ]
  })
}

resource "aws_kms_alias" "main" {
  name          = "alias/${local.name}"
  target_key_id = aws_kms_key.main.key_id
}

# --- ECR: one repo per deployable image (built upstream by release workflow) -----
resource "aws_ecr_repository" "service" {
  for_each = local.services

  name                 = each.value.repo
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration { scan_on_push = true }
  encryption_configuration {
    encryption_type = "KMS"
    kms_key         = aws_kms_key.main.arn
  }
  force_delete = false
  tags         = { Service = each.key }
}

resource "aws_ecr_lifecycle_policy" "service" {
  for_each   = aws_ecr_repository.service
  repository = each.value.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep last 30 images"
      selection = {
        tagStatus   = "any"
        countType   = "imageCountMoreThan"
        countNumber = 30
      }
      action = { type = "expire" }
    }]
  })
}

# --- IAM: execution role (pull image, read own secrets, write logs) --------------
data "aws_iam_policy_document" "ecs_tasks" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "execution" {
  name               = "${local.name}-ecs-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks.json
}

resource "aws_iam_role_policy_attachment" "execution_ecr" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy" "execution_secrets" {
  name = "${local.name}-execution-secrets"
  role = aws_iam_role.execution.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["secretsmanager:GetSecretValue"],
      Resource = ["${aws_secretsmanager_secret.app.arn}", "${aws_secretsmanager_secret.generated.arn}"]
    }]
  })
}

# --- IAM: task roles (what the running code may do) -------------------------------
resource "aws_iam_role" "task" {
  for_each           = toset(["web", "brain", "osint-backend", "embeddings", "openosint", "workers"])
  name               = "${local.name}-task-${each.key}"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks.json
}

# Web: uploads/exports bucket prefix + Bedrock invoke (model routes).
resource "aws_iam_role_policy" "web_task" {
  name = "${local.name}-web-task"
  role = aws_iam_role.task["web"].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = ["s3:GetObject", "s3:PutObject"]
        Resource = [
          "${try(one(aws_s3_bucket.app[*].arn), "")}/uploads/*",
          "${try(one(aws_s3_bucket.app[*].arn), "")}/exports/*"
        ]
      },
      {
        Effect   = "Allow"
        Action   = ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"]
        Resource = ["*"] # tighten to model ARNs when provider ADR is signed
      }
    ]
  })
}

# Brain/embeddings/osint/openosint/workers: no AWS API access by default.
# Add statements per-service only with a recorded reason (see docs/phase0-decisions.md).

# --- Secrets Manager ----------------------------------------------------------------
# Seeded operator secrets (JWT, tokens, API keys) from terraform.tfvars (git-ignored).
resource "aws_secretsmanager_secret" "app" {
  name        = "${local.name}/app"
  description = "DISHA application secrets (operator-supplied)"
  kms_key_id  = aws_kms_key.main.arn
}

resource "aws_secretsmanager_secret_version" "app" {
  count         = length(var.app_secrets) > 0 ? 1 : 0
  secret_id     = aws_secretsmanager_secret.app.id
  secret_string = jsonencode(var.app_secrets)
}

# Generated infra credentials (DB password, Redis auth, derived URLs).
resource "random_password" "db" {
  length  = 32
  special = false
}

resource "random_password" "redis" {
  count   = var.redis_auth_token == "" ? 1 : 0
  length  = 32
  special = false
}

locals {
  redis_token = var.redis_auth_token != "" ? var.redis_auth_token : try(random_password.redis[0].result, "")
}

resource "aws_secretsmanager_secret" "generated" {
  name        = "${local.name}/generated"
  description = "DISHA generated infra credentials + derived connection URLs"
  kms_key_id  = aws_kms_key.main.arn
}

resource "aws_secretsmanager_secret_version" "generated" {
  count     = local.data_enabled ? 1 : 0
  secret_id = aws_secretsmanager_secret.generated.id
  secret_string = jsonencode({
    DATABASE_URL = local.data_enabled ? "postgresql://disha:${random_password.db.result}@${aws_db_instance.main[0].endpoint}:5432/disha" : ""
    REDIS_URL    = "rediss://default:${local.redis_token}@${try(aws_elasticache_replication_group.main[0].primary_endpoint_address, "")}:6379"
  })
}

# --- CloudWatch log groups (one per service) -----------------------------------------
resource "aws_cloudwatch_log_group" "service" {
  for_each          = local.services
  name              = "/ecs/${local.name}/${each.key}"
  retention_in_days = 30
  kms_key_id        = aws_kms_key.main.arn
}
