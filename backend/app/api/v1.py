from fastapi import APIRouter

from app.admin.router import router as admin_router
from app.admin.system import router as admin_system_router
from app.analytics.router import router as analytics_router
from app.assistant.admin import router as llm_admin_router
from app.assistant.router import router as assistant_router
from app.calls.router import router as calls_router
from app.core.features import router as meta_router
from app.discovery.admin import router as discovery_admin_router
from app.discovery.router import router as discovery_router
from app.discovery.visits import router as visits_router
from app.documents.router import router as documents_router
from app.emergency.router import router as emergency_router
from app.exports.router import router as exports_router
from app.family.children import router as children_router
from app.family.guardians import router as guardians_router
from app.family.handover import router as handover_router
from app.family.router import router as family_router
from app.feedback.router import router as feedback_router
from app.identity.router import router as auth_router
from app.identity.security_router import router as security_router
from app.medications.router import router as medications_router
from app.nutrition.router import router as nutrition_router
from app.patients.router import router as patient_router
from app.preparation.router import router as preparation_router
from app.records.router import router as records_router
from app.records.scan_router import router as scan_router
from app.safety.admin import router as safety_admin_router
from app.safety.ai_alternatives import router as safety_ai_alternatives_router
from app.safety.ai_open import router as safety_ai_open_router
from app.safety.ai_pairs import router as safety_ai_pairs_router
from app.safety.ai_review import router as safety_ai_review_router
from app.safety.personal import router as safety_personal_router
from app.safety.router import router as safety_router
from app.search.router import router as search_router
from app.sharing.router import router as sharing_router
from app.timeline.router import router as timeline_router
from app.vitals.router import router as vitals_router

api_v1 = APIRouter(prefix="/api/v1")
api_v1.include_router(auth_router)
api_v1.include_router(security_router)
api_v1.include_router(documents_router)
api_v1.include_router(exports_router)
api_v1.include_router(patient_router)
api_v1.include_router(admin_router)
api_v1.include_router(admin_system_router)
api_v1.include_router(scan_router)  # before records: '/records/scan' must not read as an id
api_v1.include_router(records_router)
api_v1.include_router(medications_router)
api_v1.include_router(timeline_router)
api_v1.include_router(analytics_router)
api_v1.include_router(preparation_router)
api_v1.include_router(vitals_router)
api_v1.include_router(search_router)
api_v1.include_router(safety_router)
api_v1.include_router(safety_personal_router)
api_v1.include_router(safety_ai_pairs_router)
api_v1.include_router(safety_ai_open_router)
api_v1.include_router(safety_ai_review_router)
api_v1.include_router(safety_ai_alternatives_router)
api_v1.include_router(safety_admin_router)
api_v1.include_router(assistant_router)
api_v1.include_router(discovery_router)
api_v1.include_router(visits_router)
api_v1.include_router(discovery_admin_router)
api_v1.include_router(nutrition_router)
api_v1.include_router(sharing_router)
api_v1.include_router(family_router)
api_v1.include_router(children_router)
api_v1.include_router(handover_router)
api_v1.include_router(guardians_router)
api_v1.include_router(emergency_router)
api_v1.include_router(feedback_router)
api_v1.include_router(calls_router)
api_v1.include_router(llm_admin_router)
api_v1.include_router(meta_router)
