# Graph app-only credentials as JSON {tenantId, clientId, clientSecret}. The value is
# put with the AWS CLI, never through Terraform, so it stays out of state.
resource "aws_secretsmanager_secret" "graph" {
  name                    = "email-drafter/${var.stage}/graph"
  description             = "Entra app registration email-drafter-graph (Mail.ReadWrite, app-only)"
  recovery_window_in_days = 7
}

# Build first: bun --filter @email-drafter/drafter build
data "archive_file" "drafter" {
  type        = "zip"
  source_file = "${path.module}/../functions/drafter/dist/index.mjs"
  output_path = "${path.module}/.build/drafter.zip"
}

resource "aws_cloudwatch_log_group" "drafter" {
  name              = "/aws/lambda/email-drafter-${var.stage}-drafter"
  retention_in_days = 30
}

resource "aws_iam_role" "drafter" {
  name = "email-drafter-${var.stage}-drafter"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "drafter" {
  name = "drafter"
  role = aws_iam_role.drafter.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.drafter.arn}:*"
      },
      {
        Effect   = "Allow"
        Action   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:Query"]
        Resource = aws_dynamodb_table.main.arn
      },
      {
        Effect   = "Allow"
        Action   = "secretsmanager:GetSecretValue"
        Resource = aws_secretsmanager_secret.graph.arn
      },
      {
        # An AU inference profile routes to foundation models in Australian regions,
        # and Bedrock authorises against both the profile and the model it lands on.
        Effect = "Allow"
        Action = ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"]
        Resource = concat(
          ["arn:${data.aws_partition.current.partition}:bedrock:${var.aws_region}:${data.aws_caller_identity.current.account_id}:inference-profile/${var.bedrock_inference_profile_prefix}.anthropic.*"],
          [for r in var.bedrock_model_regions : "arn:${data.aws_partition.current.partition}:bedrock:${r}::foundation-model/anthropic.*"],
        )
      },
    ]
  })
}

resource "aws_lambda_function" "drafter" {
  function_name    = "email-drafter-${var.stage}-drafter"
  role             = aws_iam_role.drafter.arn
  runtime          = "nodejs22.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.drafter.output_path
  source_code_hash = data.archive_file.drafter.output_base64sha256
  timeout          = 300
  memory_size      = 512

  # One run at a time, so two polls can never race on the same mailbox.
  reserved_concurrent_executions = 1

  environment {
    variables = {
      TABLE_NAME       = aws_dynamodb_table.main.name
      GRAPH_SECRET_ARN = aws_secretsmanager_secret.graph.arn
      GRAPH_DRY_RUN    = tostring(var.graph_dry_run)
    }
  }

  depends_on = [aws_cloudwatch_log_group.drafter]
}

resource "aws_iam_role" "scheduler" {
  name = "email-drafter-${var.stage}-scheduler"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "scheduler.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "scheduler" {
  name = "invoke-drafter"
  role = aws_iam_role.scheduler.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "lambda:InvokeFunction"
      Resource = aws_lambda_function.drafter.arn
    }]
  })
}

resource "aws_scheduler_schedule" "drafter" {
  name                = "email-drafter-${var.stage}-poll"
  schedule_expression = "rate(5 minutes)"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = aws_lambda_function.drafter.arn
    role_arn = aws_iam_role.scheduler.arn

    retry_policy {
      maximum_retry_attempts = 0
    }
  }
}

output "graph_secret_arn" {
  value = aws_secretsmanager_secret.graph.arn
}

output "drafter_function" {
  value = aws_lambda_function.drafter.function_name
}
