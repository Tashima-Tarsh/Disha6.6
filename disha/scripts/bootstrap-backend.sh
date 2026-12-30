#!/usr/bin/env bash
# Phase 0: one-time Terraform backend bootstrap (state bucket + lock table).
# Run with a deployment identity that may create S3/DynamoDB — NOT a notebook role.
set -euo pipefail

REGION="${AWS_REGION:-ap-south-1}"
ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
BUCKET="disha-terraform-state-${ACCOUNT_ID}"
TABLE="disha-terraform-lock"

echo "Account: ${ACCOUNT_ID}  Region: ${REGION}  Bucket: ${BUCKET}"

aws s3api create-bucket --bucket "${BUCKET}" --region "${REGION}" \
  --create-bucket-configuration "LocationConstraint=${REGION}" >/dev/null 2>&1 || true

aws s3api put-bucket-versioning --bucket "${BUCKET}" \
  --versioning-configuration Status=Enabled >/dev/null
aws s3api put-bucket-encryption --bucket "${BUCKET}" \
  --server-side-encryption-configuration \
  '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}' >/dev/null
aws s3api put-public-access-block --bucket "${BUCKET}" \
  --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true >/dev/null

aws dynamodb create-table --table-name "${TABLE}" --region "${REGION}" \
  --attribute-definitions AttributeName=LockID,AttributeType=S \
  --key-schema AttributeName=LockID,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST >/dev/null 2>&1 || true
aws dynamodb wait table-exists --table-name "${TABLE}" --region "${REGION}"

cat <<EOF
Backend ready. Create disha/terraform/backend.hcl:

  bucket         = "${BUCKET}"
  key            = "disha/staging/terraform.tfstate"
  region         = "${REGION}"
  dynamodb_table = "${TABLE}"
  encrypt        = true
EOF
