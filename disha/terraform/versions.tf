terraform {
  required_version = ">= 1.9.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  # Partial backend: fill bucket/key after scripts/bootstrap-backend.sh.
  # Kept unconfigured here so `terraform init -backend=false` works in CI lint.
  backend "s3" {}
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = "disha"
      Environment = var.environment
      ManagedBy   = "terraform"
      Repository  = "Tashima-Tarsh/Disha6.6"
    }
  }
}

provider "random" {}
