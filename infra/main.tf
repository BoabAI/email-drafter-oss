terraform {
  required_version = ">= 1.9"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.0"
    }
  }
}

# Pinned explicitly so the local AWS CLI profile region cannot leak in.
provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project = "email-drafter"
      Stage   = var.stage
    }
  }
}

variable "stage" {
  description = "Deployment stage. AUTH_DISABLED is refused by the app when this is prod."
  type        = string
  default     = "dev"

  validation {
    condition     = contains(["dev", "prod"], var.stage)
    error_message = "stage must be dev or prod."
  }
}

variable "graph_dry_run" {
  description = "Set true to have the drafter log what it would draft instead of creating drafts in the mailbox."
  type        = bool
  default     = false
}

variable "aws_region" {
  description = "Region the stack is deployed to."
  type        = string
  default     = "ap-southeast-2"
}

variable "bedrock_inference_profile_prefix" {
  description = "Bedrock cross-region inference profile prefix (for example au, us, eu)."
  type        = string
  default     = "au"
}

variable "bedrock_model_regions" {
  description = "Regions whose Anthropic foundation models the inference profile may land on."
  type        = list(string)
  default     = ["ap-southeast-2", "ap-southeast-4"]
}

data "aws_caller_identity" "current" {}
data "aws_partition" "current" {}
