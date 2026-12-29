"""Pydantic models for the India government data integration layer."""

from __future__ import annotations

from pydantic import BaseModel, Field


class GovRequest(BaseModel):
    """Base request for all government adapters."""
    source: str = Field(..., description="gov adapter source key (e.g. apisetu, datagovindia)")
    operation: str = Field(..., description="adapter operation key")
    params: dict[str, str | int | float | bool | None] = Field(default_factory=dict)


class GovResponse(BaseModel):
    """Base response from any government adapter."""
    ok: bool
    source: str
    operation: str
    data: dict | list | None = None
    error: str | None = None
    request_id: str | None = None
    upstream_status: int | None = None
    cached: bool = False


class ApiSetuSpec(BaseModel):
    """Parsed API Setu OpenAPI spec metadata."""
    slug: str
    doc_type: str | None = None
    server_url: str | None = None
    required_params: list[str] = Field(default_factory=list)
    spec_path: str | None = None


class ApiSetuPullRequest(BaseModel):
    """Request to pull data from an API Setu doc-type."""
    slug: str
    doc_code: str
    params: dict[str, str | int | float | bool | None] = Field(default_factory=dict)
    fmt: str = "pdf"


class ApiSetuPullResponse(BaseModel):
    ok: bool
    slug: str
    doc_code: str
    content: bytes | None = None
    mime: str | None = None
    error: str | None = None


class DataGovIndiaRequest(BaseModel):
    """Request to data.gov.in resource API."""
    resource_id: str
    limit: int = 10
    offset: int = 0
    api_key: str | None = None


class DataGovIndiaResponse(BaseModel):
    ok: bool
    resource_id: str
    records: list[dict] | None = None
    total: int | None = None
    error: str | None = None


class PincodeLookup(BaseModel):
    pincode: str
    office_name: str | None = None
    district: str | None = None
    state: str | None = None
    division: str | None = None
    region: str | None = None
    taluk: str | None = None


class IFSCEntry(BaseModel):
    ifsc: str
    bank: str | None = None
    branch: str | None = None
    address: str | None = None
    city: str | None = None
    district: str | None = None
    state: str | None = None
    bank_code: str | None = None
    micr: str | None = None


class ElectionCandidate(BaseModel):
    constituency: str | None = None
    candidate_name: str | None = None
    party: str | None = None
    votes: int | None = None
    year: int | None = None
    state: str | None = None

