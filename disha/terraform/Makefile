TF = terraform
PHASE = phases/phase1.tfvars

.PHONY: init fmt validate plan phase1 phase2 phase3 phase4 phase5

init: ## one-time (after ../scripts/bootstrap-backend.sh)
	$(TF) init -backend-config=backend.hcl

fmt:
	$(TF) fmt -recursive

validate:
	$(TF) init -backend=false && $(TF) validate

plan:
	$(TF) plan -var-file=terraform.tfvars -var-file=$(PHASE)

phase1: PHASE = phases/phase1.tfvars
phase1: plan
	$(TF) apply -var-file=terraform.tfvars -var-file=phases/phase1.tfvars

phase2: PHASE = phases/phase2.tfvars
phase2: plan
	$(TF) apply -var-file=terraform.tfvars -var-file=phases/phase2.tfvars

phase3: PHASE = phases/phase3.tfvars
phase3: plan
	$(TF) apply -var-file=terraform.tfvars -var-file=phases/phase3.tfvars

phase4: PHASE = phases/phase4.tfvars
phase4: plan
	$(TF) apply -var-file=terraform.tfvars -var-file=phases/phase4.tfvars

phase5: PHASE = phases/phase5.tfvars
phase5: plan
	$(TF) apply -var-file=terraform.tfvars -var-file=phases/phase5.tfvars
