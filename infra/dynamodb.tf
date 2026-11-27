# Single table. Items are partitioned by mailbox (MBX#<smtp>) so shared and
# personal mailboxes behave the same.
resource "aws_dynamodb_table" "main" {
  name         = "email-drafter-${var.stage}"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"

  attribute {
    name = "pk"
    type = "S"
  }

  attribute {
    name = "sk"
    type = "S"
  }

  # Processed-message log entries expire after 90 days.
  ttl {
    attribute_name = "expiresAt"
    enabled        = true
  }

  point_in_time_recovery {
    enabled = true
  }

  deletion_protection_enabled = var.stage == "prod"
}

output "table_name" {
  value = aws_dynamodb_table.main.name
}
