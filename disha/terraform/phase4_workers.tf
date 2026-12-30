# Phase 4 — Workers + OpenOSINT. Gated by local.workers_enabled.
# desired_count stays var.worker_desired_count (default 0): enable a tool
# only after its own approval (upstream promotion checklist).

resource "aws_service_discovery_service" "openosint" {
  count = local.workers_enabled ? 1 : 0
  name  = "openosint"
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

resource "aws_ecs_task_definition" "openosint" {
  count                    = local.workers_enabled ? 1 : 0
  family                   = "${local.name}-openosint"
  network_mode             = "awsvpc"
  cpu                      = 512
  memory                   = 1024
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task["openosint"].arn
  requires_compatibilities = ["FARGATE"]

  container_definitions = jsonencode([{
    name         = "openosint"
    image        = "${aws_ecr_repository.service["openosint"].repository_url}:${var.image_tag}"
    essential    = true
    portMappings = [{ containerPort = 8055, protocol = "tcp" }]
    environment  = [{ name = "PORT", value = "8055" }]
    secrets = [{
      name      = "OPENOSINT_SERVICE_TOKEN"
      valueFrom = "${aws_secretsmanager_secret.app.arn}:DISHA_WORKER_TOKEN::"
    }]
    healthCheck = {
      command     = ["CMD-SHELL", "python -c \"import urllib.request; urllib.request.urlopen('http://127.0.0.1:8055/health', timeout=5).read()\""]
      interval    = 30
      timeout     = 5
      retries     = 3
      startPeriod = 60
    }
    logConfiguration       = local.log_config["openosint"].logConfiguration
    readonlyRootFilesystem = true
  }])
}

resource "aws_ecs_service" "openosint" {
  count            = local.workers_enabled ? 1 : 0
  name             = "openosint"
  cluster          = aws_ecs_cluster.main[0].id
  task_definition  = aws_ecs_task_definition.openosint[0].arn
  desired_count    = var.worker_desired_count
  launch_type      = "FARGATE"
  platform_version = "LATEST"
  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.tasks.id]
    assign_public_ip = false
  }
  service_registries {
    registry_arn = aws_service_discovery_service.openosint[0].arn
  }
}

locals {
  astra_workers = {
    "worker-identity"       = { repo = "worker-identity", klass = "identity" }
    "worker-infrastructure" = { repo = "worker-infrastructure", klass = "infrastructure" }
    "worker-advanced"       = { repo = "worker-advanced", klass = "advanced" }
  }
}

resource "aws_ecs_task_definition" "astra" {
  for_each                 = local.workers_enabled ? local.astra_workers : {}
  family                   = "${local.name}-${each.key}"
  network_mode             = "awsvpc"
  cpu                      = 512
  memory                   = 1024
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task["workers"].arn
  requires_compatibilities = ["FARGATE"]

  container_definitions = jsonencode([{
    name      = each.key
    image     = "${aws_ecr_repository.service[each.value.repo].repository_url}:${var.image_tag}"
    essential = true
    environment = [
      { name = "NODE_ENV", value = "production" },
      { name = "WORKER_CLASS", value = each.value.klass },
      { name = "DISHA_OSINT_POLL_MS", value = "1000" },
      # Tool gates default OFF upstream; flip per-tool in Secrets/app config after approval.
      { name = "DISHA_ASTRA6_ALL_TOOLS_ENABLED", value = "false" },
    ]
    secrets = concat(local.generated_secrets_injection, [{
      name      = "DISHA_WORKER_TOKEN"
      valueFrom = "${aws_secretsmanager_secret.app.arn}:DISHA_WORKER_TOKEN::"
    }])
    logConfiguration       = local.log_config[each.key].logConfiguration
    readonlyRootFilesystem = true
  }])
}

resource "aws_ecs_service" "astra" {
  for_each         = local.workers_enabled ? local.astra_workers : {}
  name             = each.key
  cluster          = aws_ecs_cluster.main[0].id
  task_definition  = aws_ecs_task_definition.astra[each.key].arn
  desired_count    = var.worker_desired_count
  launch_type      = "FARGATE"
  platform_version = "LATEST"
  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.tasks.id]
    assign_public_ip = false
  }
}

# Dynamic worker: uses the web image, drives web scheduler/workflow ticks.
resource "aws_ecs_task_definition" "dynamic_worker" {
  count                    = local.workers_enabled ? 1 : 0
  family                   = "${local.name}-dynamic-worker"
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task["workers"].arn
  requires_compatibilities = ["FARGATE"]

  container_definitions = jsonencode([{
    name      = "dynamic-worker"
    image     = "${aws_ecr_repository.service["web"].repository_url}:${var.image_tag}"
    command   = ["node", "scripts/dynamic-worker.mjs"]
    essential = true
    environment = [
      { name = "NODE_ENV", value = "production" },
      { name = "DISHA_INTERNAL_WEB_URL", value = local.internal_url.web },
      { name = "DISHA_SCHEDULER_POLL_SECONDS", value = "30" },
    ]
    secrets = [{
      name      = "DISHA_WORKER_TOKEN"
      valueFrom = "${aws_secretsmanager_secret.app.arn}:DISHA_WORKER_TOKEN::"
    }]
    logConfiguration       = local.log_config["web"].logConfiguration
    readonlyRootFilesystem = true
  }])
}

resource "aws_ecs_service" "dynamic_worker" {
  count            = local.workers_enabled ? 1 : 0
  name             = "dynamic-worker"
  cluster          = aws_ecs_cluster.main[0].id
  task_definition  = aws_ecs_task_definition.dynamic_worker[0].arn
  desired_count    = var.worker_desired_count
  launch_type      = "FARGATE"
  platform_version = "LATEST"
  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.tasks.id]
    assign_public_ip = false
  }
}
