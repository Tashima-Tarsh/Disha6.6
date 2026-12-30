# Phase 3 — ECS Fargate compute for the core spine. Gated by local.compute_enabled.
# Internal service DNS (CloudMap) preserves upstream env-var wiring 1:1.

resource "aws_ecs_cluster" "main" {
  count = local.compute_enabled ? 1 : 0
  name  = local.name

  setting {
    name  = "containerInsights"
    value = "enabled"
  }
  tags = { Name = "${local.name}-cluster" }
}

resource "aws_service_discovery_private_dns_namespace" "internal" {
  count       = local.compute_enabled ? 1 : 0
  name        = "${local.name}.internal"
  description = "DISHA internal service discovery"
  vpc         = aws_vpc.main.id
}

resource "aws_service_discovery_service" "private" {
  for_each = local.compute_enabled ? toset(["brain", "osint-backend", "embeddings", "web"]) : toset([])

  name = each.key
  dns_config {
    namespace_id = aws_service_discovery_private_dns_namespace.internal[0].id
    dns_records {
      ttl  = 10
      type = "A"
    }
    routing_policy = "MULTIPLE"
  }
  health_check_custom_config { failure_threshold = 1 }
}

locals {
  # Secrets injected from Secrets Manager (keys must exist in the app secret).
  app_secret_keys = [
    "DISHA_JWT_SECRET", "DISHA_AUTH_PEPPER", "DISHA_BRAIN_API_TOKEN",
    "DISHA_RESEARCH_RUNTIME_TOKEN", "DISHA_WORKER_TOKEN", "DISHA_OSINT_API_KEY",
  ]
  app_secrets_injection = [
    for k in local.app_secret_keys : {
      name      = k
      valueFrom = "${aws_secretsmanager_secret.app.arn}:${k}::"
    }
  ]
  generated_secrets_injection = [
    for k in ["DATABASE_URL", "REDIS_URL"] : {
      name      = k
      valueFrom = "${aws_secretsmanager_secret.generated.arn}:${k}::"
    }
  ]

  log_config = { for name in keys(local.services) : name => {
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.service[name].name
        awslogs-region        = var.region
        awslogs-stream-prefix = name
      }
    }
  } }

  web_env = [
    { name = "NODE_ENV", value = "production" },
    { name = "DISHA_TRUST_PROXY", value = "true" },
    { name = "DISHA_REQUIRE_REDIS", value = "true" },
    { name = "DISHA_DATABASE_SSL", value = "true" },
    { name = "DISHA_EVIDENCE_LEDGER_MODE", value = "postgres" },
    { name = "DISHA_ALLOWED_ORIGINS", value = local.app_url },
    { name = "NEXT_PUBLIC_APP_URL", value = local.app_url },
    { name = "DISHA_BRAIN_URL", value = local.internal_url.brain },
    { name = "DISHA_RESEARCH_RUNTIME_URL", value = local.internal_url.brain },
    { name = "DISHA_OSINT_BACKEND_URL", value = local.internal_url.osint },
    { name = "DISHA_EMBEDDING_PROVIDER", value = "openai-compatible" },
    { name = "DISHA_EMBEDDING_BASE_URL", value = "${local.internal_url.embeddings}/v1" },
    { name = "DISHA_WORKSPACE_ROOT", value = "/data/workspace" },
    { name = "OPENAI_BASE_URL", value = "https://api.openai.com/v1" },
    { name = "DISHA_LOCAL_ONLY_MODE", value = "false" },
  ]
}

resource "aws_efs_access_point" "main" {
  count          = local.data_enabled ? 1 : 0
  file_system_id = aws_efs_file_system.main[0].id
  posix_user {
    uid = 1001
    gid = 1001
  }
  root_directory {
    path = "/disha"
    creation_info {
      owner_uid   = 1001
      owner_gid   = 1001
      permissions = "0755"
    }
  }
}

# --- One-off migration task (run before web rollout; never a service) ---
resource "aws_ecs_task_definition" "migrate" {
  count                    = local.compute_enabled ? 1 : 0
  family                   = "${local.name}-web-migrate"
  network_mode             = "awsvpc"
  cpu                      = 512
  memory                   = 1024
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task["web"].arn
  requires_compatibilities = ["FARGATE"]

  container_definitions = jsonencode([{
    name        = "migrate"
    image       = "${aws_ecr_repository.service["web"].repository_url}:${var.image_tag}"
    command     = ["node", "scripts/apply-schema.mjs"]
    environment = [{ name = "NODE_ENV", value = "production" }]
    secrets     = local.generated_secrets_injection
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.service["web"].name
        awslogs-region        = var.region
        awslogs-stream-prefix = "migrate"
      }
    }
    readonlyRootFilesystem = true
    mountPoints            = local.data_enabled ? [{ sourceVolume = "efs", containerPath = "/data", readOnly = false }] : []
  }])
  dynamic "volume" {
    for_each = local.data_enabled && local.compute_enabled ? [1] : []
    content {
      name = "efs"
      efs_volume_configuration {
        file_system_id     = aws_efs_file_system.main[0].id
        transit_encryption = "ENABLED"
        authorization_config {
          access_point_id = aws_efs_access_point.main[0].id
        }
      }
    }
  }
}

# --- Core services -----------------------------------------------------
resource "aws_ecs_task_definition" "web" {
  count                    = local.compute_enabled ? 1 : 0
  family                   = "${local.name}-web"
  network_mode             = "awsvpc"
  cpu                      = var.web_cpu
  memory                   = var.web_memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task["web"].arn
  requires_compatibilities = ["FARGATE"]
  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([{
    name         = "web"
    image        = "${aws_ecr_repository.service["web"].repository_url}:${var.image_tag}"
    essential    = true
    portMappings = [{ containerPort = 3000, protocol = "tcp" }]
    environment  = local.web_env
    secrets      = concat(local.app_secrets_injection, local.generated_secrets_injection)
    healthCheck = {
      command     = ["CMD-SHELL", "node -e \"fetch('http://127.0.0.1:3000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))\""]
      interval    = 30
      timeout     = 5
      retries     = 3
      startPeriod = 60
    }
    logConfiguration       = local.log_config["web"].logConfiguration
    readonlyRootFilesystem = true
    mountPoints            = [{ sourceVolume = "efs", containerPath = "/data", readOnly = false }]
  }])
  dynamic "volume" {
    for_each = local.data_enabled && local.compute_enabled ? [1] : []
    content {
      name = "efs"
      efs_volume_configuration {
        file_system_id     = aws_efs_file_system.main[0].id
        transit_encryption = "ENABLED"
        authorization_config {
          access_point_id = aws_efs_access_point.main[0].id
        }
      }
    }
  }
}

resource "aws_ecs_service" "web" {
  count            = local.compute_enabled ? 1 : 0
  name             = "web"
  cluster          = aws_ecs_cluster.main[0].id
  task_definition  = aws_ecs_task_definition.web[0].arn
  desired_count    = var.web_desired_count
  launch_type      = "FARGATE"
  platform_version = "LATEST"

  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.web.id]
    assign_public_ip = false
  }
  load_balancer {
    target_group_arn = aws_lb_target_group.web[0].arn
    container_name   = "web"
    container_port   = 3000
  }
  service_registries {
    registry_arn = aws_service_discovery_service.private["web"].arn
  }
  depends_on = [aws_lb_listener.main]
}

resource "aws_ecs_task_definition" "brain" {
  count                    = local.compute_enabled ? 1 : 0
  family                   = "${local.name}-brain"
  network_mode             = "awsvpc"
  cpu                      = var.brain_cpu
  memory                   = var.brain_memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task["brain"].arn
  requires_compatibilities = ["FARGATE"]

  container_definitions = jsonencode([{
    name         = "brain"
    image        = "${aws_ecr_repository.service["brain"].repository_url}:${var.image_tag}"
    essential    = true
    portMappings = [{ containerPort = 8080, protocol = "tcp" }]
    environment = [
      { name = "DISHA_BRAIN_API_HOST", value = "0.0.0.0" },
      { name = "DISHA_BRAIN_API_PORT", value = "8080" },
      { name = "DISHA_BRAIN_DB_PATH", value = "/data/disha_brain.db" },
      { name = "DISHA_ALLOWED_ORIGINS", value = local.app_url },
    ]
    secrets = [{
      name      = "DISHA_BRAIN_API_TOKEN"
      valueFrom = "${aws_secretsmanager_secret.app.arn}:DISHA_BRAIN_API_TOKEN::"
    }]
    healthCheck = {
      command     = ["CMD-SHELL", "python -c \"import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/api/v1/health', timeout=5).read()\""]
      interval    = 30
      timeout     = 5
      retries     = 3
      startPeriod = 60
    }
    logConfiguration       = local.log_config["brain"].logConfiguration
    readonlyRootFilesystem = true
    mountPoints            = [{ sourceVolume = "efs", containerPath = "/data", readOnly = false }]
  }])
  dynamic "volume" {
    for_each = local.data_enabled && local.compute_enabled ? [1] : []
    content {
      name = "efs"
      efs_volume_configuration {
        file_system_id     = aws_efs_file_system.main[0].id
        transit_encryption = "ENABLED"
        authorization_config {
          access_point_id = aws_efs_access_point.main[0].id
        }
      }
    }
  }
}

resource "aws_ecs_service" "brain" {
  count            = local.compute_enabled ? 1 : 0
  name             = "brain"
  cluster          = aws_ecs_cluster.main[0].id
  task_definition  = aws_ecs_task_definition.brain[0].arn
  desired_count    = 1
  launch_type      = "FARGATE"
  platform_version = "LATEST"
  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.tasks.id]
    assign_public_ip = false
  }
  service_registries {
    registry_arn = aws_service_discovery_service.private["brain"].arn
  }
}

resource "aws_ecs_task_definition" "osint" {
  count                    = local.compute_enabled ? 1 : 0
  family                   = "${local.name}-osint-backend"
  network_mode             = "awsvpc"
  cpu                      = var.osint_cpu
  memory                   = var.osint_memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task["osint-backend"].arn
  requires_compatibilities = ["FARGATE"]

  container_definitions = jsonencode([{
    name         = "osint-backend"
    image        = "${aws_ecr_repository.service["osint-backend"].repository_url}:${var.image_tag}"
    essential    = true
    portMappings = [{ containerPort = 8000, protocol = "tcp" }]
    environment = [
      { name = "PORT", value = "8000" },
      { name = "DISHA_WORKSPACE_ROOT", value = "/data/workspace" },
      { name = "DISHA_DATA_ROOT", value = "/data" },
      { name = "DISHA_ALLOWED_ORIGINS", value = local.app_url },
    ]
    secrets = [{
      name      = "DISHA_OSINT_API_KEY"
      valueFrom = "${aws_secretsmanager_secret.app.arn}:DISHA_WORKER_TOKEN::"
    }]
    healthCheck = {
      command     = ["CMD-SHELL", "python3 -c \"import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/tools/status', timeout=5).read()\""]
      interval    = 30
      timeout     = 5
      retries     = 3
      startPeriod = 60
    }
    logConfiguration = local.log_config["osint-backend"].logConfiguration
    mountPoints      = [{ sourceVolume = "efs", containerPath = "/data", readOnly = false }]
  }])
  dynamic "volume" {
    for_each = local.data_enabled && local.compute_enabled ? [1] : []
    content {
      name = "efs"
      efs_volume_configuration {
        file_system_id     = aws_efs_file_system.main[0].id
        transit_encryption = "ENABLED"
        authorization_config {
          access_point_id = aws_efs_access_point.main[0].id
        }
      }
    }
  }
}

resource "aws_ecs_service" "osint" {
  count            = local.compute_enabled ? 1 : 0
  name             = "osint-backend"
  cluster          = aws_ecs_cluster.main[0].id
  task_definition  = aws_ecs_task_definition.osint[0].arn
  desired_count    = 1
  launch_type      = "FARGATE"
  platform_version = "LATEST"
  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.tasks.id]
    assign_public_ip = false
  }
  service_registries {
    registry_arn = aws_service_discovery_service.private["osint-backend"].arn
  }
}

resource "aws_ecs_task_definition" "embeddings" {
  count                    = local.compute_enabled ? 1 : 0
  family                   = "${local.name}-embeddings"
  network_mode             = "awsvpc"
  cpu                      = var.embeddings_cpu
  memory                   = var.embeddings_memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task["embeddings"].arn
  requires_compatibilities = ["FARGATE"]

  container_definitions = jsonencode([{
    name         = "embeddings"
    image        = "${aws_ecr_repository.service["embeddings"].repository_url}:${var.image_tag}"
    essential    = true
    portMappings = [{ containerPort = 8081, protocol = "tcp" }]
    environment = [
      { name = "DISHA_EMBEDDING_MODEL", value = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2" },
      { name = "DISHA_EMBEDDING_DIMENSIONS", value = "384" },
    ]
    healthCheck = {
      command     = ["CMD-SHELL", "python -c \"import urllib.request; urllib.request.urlopen('http://127.0.0.1:8081/health', timeout=5).read()\""]
      interval    = 30
      timeout     = 10
      retries     = 3
      startPeriod = 180
    }
    logConfiguration = local.log_config["embeddings"].logConfiguration
    mountPoints      = [{ sourceVolume = "efs", containerPath = "/models", readOnly = false }]
  }])
  dynamic "volume" {
    for_each = local.data_enabled && local.compute_enabled ? [1] : []
    content {
      name = "efs"
      efs_volume_configuration {
        file_system_id     = aws_efs_file_system.main[0].id
        transit_encryption = "ENABLED"
        authorization_config {
          access_point_id = aws_efs_access_point.main[0].id
        }
      }
    }
  }
}

resource "aws_ecs_service" "embeddings" {
  count            = local.compute_enabled ? 1 : 0
  name             = "embeddings"
  cluster          = aws_ecs_cluster.main[0].id
  task_definition  = aws_ecs_task_definition.embeddings[0].arn
  desired_count    = 1
  launch_type      = "FARGATE"
  platform_version = "LATEST"
  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.tasks.id]
    assign_public_ip = false
  }
  service_registries {
    registry_arn = aws_service_discovery_service.private["embeddings"].arn
  }
}
