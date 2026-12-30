output "vpc_id" {
  value = aws_vpc.main.id
}

output "ecr_repositories" {
  description = "Push CI-built images here (tag = git SHA, then set var.image_tag)."
  value       = { for k, r in aws_ecr_repository.service : k => r.repository_url }
}

output "alb_dns_name" {
  value = local.compute_enabled ? aws_lb.main[0].dns_name : null
}

output "rds_endpoint" {
  value = local.data_enabled ? aws_db_instance.main[0].endpoint : null
}

output "redis_primary_endpoint" {
  value = local.data_enabled ? aws_elasticache_replication_group.main[0].primary_endpoint_address : null
}

output "app_secret_arn" {
  value = aws_secretsmanager_secret.app.arn
}

output "generated_secret_arn" {
  value = aws_secretsmanager_secret.generated.arn
}

output "ecs_cluster_name" {
  value = local.compute_enabled ? aws_ecs_cluster.main[0].name : null
}
