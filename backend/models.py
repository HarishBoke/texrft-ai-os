from __future__ import annotations

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class ShadePredictionRequest(BaseModel):
    batch_id: Optional[str] = None
    substrate: str = Field(default="Cotton 100% 30s Combed")
    dye_class: str = Field(default="Reactive")
    target_l: float = Field(ge=0, le=100)
    target_a: float = Field(ge=-128, le=128)
    target_b: float = Field(ge=-128, le=128)
    actual_l: float = Field(ge=0, le=100)
    actual_a: float = Field(ge=-128, le=128)
    actual_b: float = Field(ge=-128, le=128)
    bath_ph: float = Field(default=10.8, ge=1.0, le=14.0)
    bath_temp_c: float = Field(default=60.0, ge=20.0, le=140.0)
    liquor_ratio: float = Field(default=8.0, ge=3.0, le=20.0)
    batch_weight_kg: float = Field(default=450.0, gt=0)


class CorrectiveAction(BaseModel):
    component: str
    adjustment: str
    reason: str


class ShadePredictionResponse(BaseModel):
    delta_e_76: float
    delta_e_cmc: float
    rft_status: Literal["PASS", "CORRECTIVE_DOSE", "REDYE_RISK"]
    rft_pass_probability: float
    predicted_post_correction_delta_e: float
    water_saved_liters: int
    cost_saved_inr: int
    dosing_recommendations: list[CorrectiveAction]
    process_warnings: list[str]


class ApplyCorrectionRequest(BaseModel):
    note: Optional[str] = None


class VisionScanRequest(BaseModel):
    roll_code: str
    style_code: str
    fabric_name: str
    supplier: str
    length_yd: float = Field(gt=0)
    width_in: float = Field(gt=0)
    gsm_target: float = Field(gt=0)
    gsm_actual: float = Field(gt=0)
    defects: dict[str, int] = Field(
        default_factory=lambda: {
            "holes": 0,
            "slubs": 2,
            "oil_stains": 1,
            "barre": 0,
            "shade_drift": 0,
        }
    )


class RollDecisionRequest(BaseModel):
    decision: Literal["Released", "Quarantined"]
    reason: Optional[str] = None


class DefectLogRequest(BaseModel):
    line_id: str
    defect_type: str
    count: int = Field(ge=1, le=500)
    style_code: Optional[str] = None


class ApprovalDecisionRequest(BaseModel):
    decision: Literal["approved", "rejected"]
    reviewer: str = "Jignesh Patel"


class MilestoneUpdateRequest(BaseModel):
    action: Literal["complete_next", "replan"]


class DispatchUpdateRequest(BaseModel):
    action: Literal["advance_stage", "book_inspection", "pass_inspection", "generate_eway"]


class CopilotRequest(BaseModel):
    question: str = Field(min_length=2, max_length=1000)


class CopilotResponse(BaseModel):
    answer: str
    tools_used: list[str]
    metrics_snapshot: dict[str, Any]
    source: Literal["llm_grounded", "deterministic_rft_engine"]


class McpJsonRpcRequest(BaseModel):
    jsonrpc: str = "2.0"
    id: Optional[Any] = None
    method: str
    params: Optional[dict[str, Any]] = None


class LoginRequest(BaseModel):
    email: str
    password: str


class CreateUserRequest(BaseModel):
    email: str
    name: str
    role: Literal["owner", "master_dyer", "qc_lead", "floor_supervisor", "merchandiser"]
    password: str = Field(min_length=6)


class CreateApiKeyRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    scopes: list[str] = Field(default_factory=lambda: ["mcp:read", "mcp:write", "api:read"])


class CreateStyleOrderRequest(BaseModel):
    style_code: str = Field(min_length=2, max_length=20)
    style_name: str = Field(min_length=3, max_length=100)
    buyer: str = Field(min_length=2, max_length=100)
    buyer_city: str = Field(default="Mumbai")
    season: str = Field(default="Winter Drop")
    order_qty: int = Field(gt=0)
    pcs_per_carton: int = Field(default=40, gt=0)
    ex_factory_date: str = Field(default="15 Feb")
    days_to_dispatch: int = Field(default=30, ge=1)
    order_value_inr: int = Field(default=1500000, gt=0)
