# Phase 5 — Observability: alarms + dashboard. Cheap, always on when the
# plane it watches exists. Wire alarm_actions to SNS/email/PD in tfvars stage.

locals {
  # CloudWatch ALB dimension is the ARN suffix "app/<name>/<id>".
  alb_suffix = local.compute_enabled ? join("/", slice(split("/", aws_lb.main[0].arn), 1, 4)) : ""
}

variable "alarm_actions" {
  description = "SNS topic ARNs / actions for alarms. Empty = alarms exist but notify nobody (set before production)."
  type        = list(string)
  default     = []
}

resource "aws_cloudwatch_metric_alarm" "alb_5xx" {
  count               = local.compute_enabled ? 1 : 0
  alarm_name          = "${local.name}-alb-5xx"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HTTPCode_ELB_5XX_Count"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 2
  threshold           = 10
  comparison_operator = "GreaterThanThreshold"
  dimensions          = { LoadBalancer = local.alb_suffix }
  alarm_actions       = var.alarm_actions
  treat_missing_data  = "notBreaching"
}

resource "aws_cloudwatch_metric_alarm" "rds_cpu" {
  count               = local.data_enabled ? 1 : 0
  alarm_name          = "${local.name}-rds-cpu"
  namespace           = "AWS/RDS"
  metric_name         = "CPUUtilization"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 3
  threshold           = 80
  comparison_operator = "GreaterThanThreshold"
  dimensions          = { DBInstanceIdentifier = aws_db_instance.main[0].id }
  alarm_actions       = var.alarm_actions
}

resource "aws_cloudwatch_metric_alarm" "rds_storage" {
  count               = local.data_enabled ? 1 : 0
  alarm_name          = "${local.name}-rds-storage"
  namespace           = "AWS/RDS"
  metric_name         = "FreeStorageSpace"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 1
  threshold           = 10737418240 # 10 GiB
  comparison_operator = "LessThanThreshold"
  dimensions          = { DBInstanceIdentifier = aws_db_instance.main[0].id }
  alarm_actions       = var.alarm_actions
}

resource "aws_cloudwatch_metric_alarm" "redis_memory" {
  count               = local.data_enabled ? 1 : 0
  alarm_name          = "${local.name}-redis-memory"
  namespace           = "AWS/ElastiCache"
  metric_name         = "DatabaseMemoryUsagePercentage"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 3
  threshold           = 85
  comparison_operator = "GreaterThanThreshold"
  dimensions          = { CacheClusterId = aws_elasticache_replication_group.main[0].id }
  alarm_actions       = var.alarm_actions
}

resource "aws_cloudwatch_dashboard" "main" {
  count          = local.compute_enabled ? 1 : 0
  dashboard_name = local.name
  dashboard_body = jsonencode({
    widgets = [
      {
        type = "metric", x = 0, y = 0, width = 12, height = 6
        properties = {
          title  = "ALB requests / 5xx"
          region = var.region
          metrics = [
            ["AWS/ApplicationELB", "RequestCount", "LoadBalancer", local.alb_suffix],
            ["AWS/ApplicationELB", "HTTPCode_ELB_5XX_Count", "LoadBalancer", local.alb_suffix],
          ]
          period = 300, stat = "Sum"
        }
      },
      {
        type = "metric", x = 12, y = 0, width = 12, height = 6
        properties = {
          title  = "RDS CPU / connections"
          region = var.region
          metrics = [
            ["AWS/RDS", "CPUUtilization", "DBInstanceIdentifier", aws_db_instance.main[0].id],
            ["AWS/RDS", "DatabaseConnections", "DBInstanceIdentifier", aws_db_instance.main[0].id],
          ]
          period = 300, stat = "Average"
        }
      }
    ]
  })
}
