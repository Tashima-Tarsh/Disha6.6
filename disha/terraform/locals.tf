locals {
  name = "${var.project}-${var.environment}"

  # Phases after 1 depend on earlier ones; never enable a later plane alone.
  data_enabled    = var.enable_data_plane
  compute_enabled = var.enable_compute_plane && var.enable_data_plane
  workers_enabled = var.enable_workers && var.enable_compute_plane

  services = {
    web                   = { port = 3000, repo = "disha-web" }
    brain                 = { port = 8080, repo = "disha-brain" }
    osint-backend         = { port = 8000, repo = "disha-osint-backend" }
    embeddings            = { port = 8081, repo = "disha-embeddings" }
    openosint             = { port = 8055, repo = "disha-openosint" }
    worker-identity       = { port = null, repo = "disha-worker-identity" }
    worker-infrastructure = { port = null, repo = "disha-worker-infrastructure" }
    worker-advanced       = { port = null, repo = "disha-worker-advanced" }
  }

  # Internal DNS names (ECS CloudMap, phase 3) keep upstream env URLs valid.
  internal_url = {
    brain      = "http://brain.${local.name}.internal:8080"
    osint      = "http://osint-backend.${local.name}.internal:8000"
    embeddings = "http://embeddings.${local.name}.internal:8081"
    openosint  = "http://openosint.${local.name}.internal:8055"
    web        = "http://web.${local.name}.internal:3000"
  }

  app_url = var.domain_name != "" ? "https://${var.domain_name}" : ""
}
