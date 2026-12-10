import json
from datetime import datetime, timezone
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.database.session import Base, SessionLocal, engine
from app.models import (
    AIAgent,
    Alert,
    EmergencyContact,
    HazardClassification,
    Incident,
    IncidentTimeline,
    InventoryItem,
    Location,
    RiskAssessment,
    Role,
    Route,
    Shelter,
    User,
    Vehicle,
    Volunteer,
    Warehouse,
)

AGENT_DEFINITIONS = [
    ("command_coordinator", "AI Emergency Command Coordinator", "Central Orchestrator", "coordinator",
     "Central multi-agent orchestrator that receives incidents, coordinates specialist agents, builds shared context, and updates response state."),
    ("weather_monitoring", "Weather Monitoring Agent", "Meteorology Analyst", "prediction",
     "Monitors rainfall, wind speed, storm pressure, and weather advisories (Open-Meteo / simulated feeds)."),
    ("hazard_detection", "Hazard Detection Agent", "Multi-Hazard Classifier", "detection",
     "Classifies floods, cyclones, storms, tornadoes, fires, earthquakes, landslides, tsunamis, industrial accidents, and water emergencies."),
    ("risk_assessment", "Risk Assessment Agent", "Severity & Vulnerability Scorer", "assessment",
     "Computes risk score, urgency, estimated affected population, infrastructure exposure, and vulnerability factors."),
    ("early_warning", "Early Warning Agent", "Advisory & Alert Generator", "prevention",
     "Drafts multilingual early warnings while distinguishing official alerts, AI estimates, and simulated advisories."),
    ("location_verification", "Location Verification Agent", "Geospatial Validator", "verification",
     "Verifies coordinates, separates reporter vs. affected location, checks duplicates, and validates district boundaries."),
    ("emergency_communication", "Emergency Communication Agent", "Dispatch Draft Specialist", "coordination",
     "Prepares structured dispatch payloads for Fire, Ambulance, Police, Hospitals, and Water Rescue awaiting admin authorization."),
    ("fire_and_rescue", "Fire and Rescue Agent", "Structural & Fire Specialist", "response",
     "Plans fire suppression, urban search-and-rescue equipment, and structural hazard containment."),
    ("medical_coordination", "Medical Coordination Agent", "Triage & Ambulance Planner", "response",
     "Coordinates medical triage, trauma kits, ambulance allocation, and hospital readiness."),
    ("police_coordination", "Police Coordination Agent", "Traffic & Perimeter Coordinator", "response",
     "Plans perimeter security, crowd evacuation corridors, and traffic diversion around road closures."),
    ("disaster_response", "Disaster Response Agent", "Field Operations Planner", "response",
     "Coordinates multi-agency field response checklists for floods, cyclones, landslides, and water rescues."),
    ("inventory_logistics", "Inventory and Logistics Agent", "Supply Chain Optimizer", "logistics",
     "Checks warehouse stock, flags shortages, and prioritizes relief allocation by urgency, population, and vulnerability."),
    ("vehicle_tracking", "Vehicle Tracking Agent", "Fleet Assignment Coordinator", "logistics",
     "Recommends available simulated rescue boats, relief trucks, and medical vans based on hazard and proximity."),
    ("route_planning", "Route Planning Agent", "Safe Corridor Router", "logistics",
     "Plans relief routes while checking simulated road closures, flooded bridges, and alternate corridors."),
    ("shelter_management", "Shelter Management Agent", "Evacuation Camp Coordinator", "shelter",
     "Evaluates nearby shelter capacity, occupancy headroom, and available facilities (water, medical, power)."),
    ("volunteer_coordination", "Volunteer Coordination Agent", "Community Responder Matcher", "community",
     "Matches available trained volunteers by skill set (boat handling, first aid, translation) and district."),
    ("public_information", "Public Information Agent", "Multilingual Public Broadcaster", "communication",
     "Generates clear public safety bulletins in English, Telugu, and Hindi without unverified speculation."),
    ("situation_report", "Situation Report Agent", "SitRep Synthesizer", "reporting",
     "Compiles concise executive situation reports (SitReps) from verified facts, agent outputs, and logistics state."),
    ("incident_timeline", "Incident Timeline Agent", "Chronology Recorder", "reporting",
     "Maintains structured, auditable incident timeline milestones across reporting, verification, dispatch, and delivery."),
    ("personal_safety_assistant", "Personal Safety Assistant", "Citizen Guidance Advisor", "assistant",
     "Provides multilingual preparedness checklists, hazard-specific safety steps, and verified shelter guidance."),
    ("misinformation_detection", "Misinformation Detection Agent", "Credibility & Rumor Checker", "verification",
     "Flags unverified claims, earthquake-prediction hoaxes, duplicate spam, and missing corroboration."),
    ("recovery_analytics", "Recovery Analytics Agent", "Post-Event Impact Analyst", "analytics",
     "Tracks response SLAs, relief fulfillment rates, shelter utilization, and recovery readiness metrics."),
]


def _ensure_schema_columns() -> None:
    """Safely add new columns to pre-existing SQLite/PostgreSQL tables without dropping user data."""
    insp = inspect(engine)
    if "incidents" in insp.get_table_names():
        cols = {c["name"] for c in insp.get_columns("incidents")}
        with engine.begin() as conn:
            if "client_report_id" not in cols:
                conn.execute(text("ALTER TABLE incidents ADD COLUMN client_report_id VARCHAR(64)"))
                conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_incidents_client_report_id ON incidents (client_report_id)"))
            if "recorded_offline_at" not in cols:
                conn.execute(text("ALTER TABLE incidents ADD COLUMN recorded_offline_at VARCHAR(64)"))


def init_db() -> None:
    """Create all tables and seed initial demo data if the database is empty."""
    Base.metadata.create_all(bind=engine)
    _ensure_schema_columns()
    db = SessionLocal()
    try:
        _seed_initial_data(db)
    finally:
        db.close()


def _seed_initial_data(db: Session) -> None:
    # 1. Roles
    if db.query(Role).count() == 0:
        roles = [
            Role(name="admin", description="Command centre administrator with dispatch approval authority",
                 permissions_json=json.dumps(["*"])),
            Role(name="responder", description="Emergency responder / rescue team lead",
                 permissions_json=json.dumps(["incidents:read", "incidents:update", "vehicles:update", "relief:update", "shelters:update"])),
            Role(name="coordinator", description="AI & logistics operations coordinator",
                 permissions_json=json.dumps(["incidents:read", "incidents:verify", "agents:run", "relief:create", "inventory:update"])),
            Role(name="volunteer", description="Verified community volunteer",
                 permissions_json=json.dumps(["incidents:read", "shelters:read", "volunteers:self"])),
            Role(name="citizen", description="Public citizen reporter",
                 permissions_json=json.dumps(["incidents:create", "incidents:read_public", "assistant:chat", "voice:submit"])),
        ]
        db.add_all(roles)
        db.flush()

    role_map = {r.name: r.id for r in db.query(Role).all()}

    # 2. Demo Users
    if db.query(User).count() == 0:
        demo_users = [
            User(
                email="admin@resqnet.ai",
                full_name="Ananya Rao (Demo Admin)",
                phone="+91-90000-00001",
                hashed_password=hash_password("Admin@1234"),
                role_id=role_map["admin"],
                preferred_language="en",
            ),
            User(
                email="responder@resqnet.ai",
                full_name="Vikram Reddy (Demo Rescue Lead)",
                phone="+91-90000-00002",
                hashed_password=hash_password("Rescue@1234"),
                role_id=role_map["responder"],
                preferred_language="te",
            ),
            User(
                email="citizen@resqnet.ai",
                full_name="Priya Sharma (Demo Citizen)",
                phone="+91-90000-00003",
                hashed_password=hash_password("Citizen@1234"),
                role_id=role_map["citizen"],
                preferred_language="hi",
            ),
        ]
        db.add_all(demo_users)
        db.flush()

    # 3. 22 AI Agents (Central Coordinator + 21 Specialised)
    existing_keys = {a.agent_key for a in db.query(AIAgent).all()}
    for key, name, role_title, category, desc in AGENT_DEFINITIONS:
        if key not in existing_keys:
            db.add(AIAgent(
                agent_key=key,
                name=name,
                role_title=role_title,
                category=category,
                description=desc,
                status="idle",
                total_runs=0,
            ))
    db.flush()

    # 4. Warehouses & Inventory
    if db.query(Warehouse).count() == 0:
        w1 = Warehouse(
            name="Vijayawada Central Relief Depot (Simulated)",
            code="WH-VJA-01",
            address="NH-16 Logistics Park, Vijayawada",
            district="NTR / Krishna",
            latitude=16.5193,
            longitude=80.6305,
            is_simulated=True,
            manager_name="K. Srinivas (Demo)",
        )
        w2 = Warehouse(
            name="Visakhapatnam Coastal Hub (Simulated)",
            code="WH-VSP-02",
            address="Port Road Emergency Depot, Visakhapatnam",
            district="Visakhapatnam",
            latitude=17.7118,
            longitude=83.3019,
            is_simulated=True,
            manager_name="M. Devi (Demo)",
        )
        w3 = Warehouse(
            name="Hyderabad State Reserve Depot (Simulated)",
            code="WH-HYD-03",
            address="Uppal Disaster Supply Hub, Hyderabad",
            district="Hyderabad",
            latitude=17.4065,
            longitude=78.5597,
            is_simulated=True,
            manager_name="R. Khan (Demo)",
        )
        db.add_all([w1, w2, w3])
        db.flush()

        inv_rows = [
            InventoryItem(warehouse_id=w1.id, item_name="Ready-to-Eat Food Kits", category="food", unit="kits",
                          quantity_available=650, quantity_allocated=80, reorder_threshold=150, is_shortage=False),
            InventoryItem(warehouse_id=w1.id, item_name="Potable Drinking Water (20L)", category="water", unit="cans",
                          quantity_available=420, quantity_allocated=60, reorder_threshold=120, is_shortage=False),
            InventoryItem(warehouse_id=w1.id, item_name="ORS & Flood Waterborne Medicine Pack", category="medicines", unit="packs",
                          quantity_available=42, quantity_allocated=15, reorder_threshold=80, is_shortage=True),
            InventoryItem(warehouse_id=w1.id, item_name="Trauma First-Aid Kits", category="first_aid", unit="kits",
                          quantity_available=140, quantity_allocated=20, reorder_threshold=50, is_shortage=False),
            InventoryItem(warehouse_id=w1.id, item_name="Thermal Blankets", category="blankets", unit="pieces",
                          quantity_available=35, quantity_allocated=10, reorder_threshold=100, is_shortage=True),
            InventoryItem(warehouse_id=w1.id, item_name="Emergency Rainwear & Clothing Sets", category="clothing", unit="sets",
                          quantity_available=260, quantity_allocated=30, reorder_threshold=60, is_shortage=False),
            InventoryItem(warehouse_id=w1.id, item_name="Inflatable Life Jackets & Solar Lamps", category="emergency_supplies", unit="units",
                          quantity_available=190, quantity_allocated=25, reorder_threshold=50, is_shortage=False),
            InventoryItem(warehouse_id=w2.id, item_name="Cyclone Tarpaulins & Rope Kits", category="emergency_supplies", unit="kits",
                          quantity_available=310, quantity_allocated=40, reorder_threshold=75, is_shortage=False),
            InventoryItem(warehouse_id=w2.id, item_name="Potable Drinking Water (20L)", category="water", unit="cans",
                          quantity_available=540, quantity_allocated=50, reorder_threshold=100, is_shortage=False),
            InventoryItem(warehouse_id=w3.id, item_name="Emergency Medical Trauma Kits", category="medicines", unit="kits",
                          quantity_available=220, quantity_allocated=10, reorder_threshold=60, is_shortage=False),
        ]
        db.add_all(inv_rows)
        db.flush()

    # 5. Shelters
    if db.query(Shelter).count() == 0:
        shelters = [
            Shelter(
                name="Vijayawada Municipal High School Relief Camp (Simulated)",
                address="Governorpet, Vijayawada",
                district="NTR / Krishna",
                latitude=16.5122,
                longitude=80.6319,
                capacity=450,
                occupancy=140,
                facilities_json=json.dumps(["Drinking Water", "Medical Desk", "Backup Generator", "Sanitation"]),
                status="Open",
                contact_phone="Demo Shelter Desk +91-866-000-101",
                is_simulated=True,
            ),
            Shelter(
                name="Krishna Riverbank Elevated Community Hall (Simulated)",
                address="Bhavanipuram, Vijayawada",
                district="NTR / Krishna",
                latitude=16.5268,
                longitude=80.5974,
                capacity=300,
                occupancy=85,
                facilities_json=json.dumps(["Drinking Water", "Food Kitchen", "Women & Child Safe Zone"]),
                status="Open",
                contact_phone="Demo Shelter Desk +91-866-000-102",
                is_simulated=True,
            ),
            Shelter(
                name="Kakinada Multi-Purpose Cyclone Shelter (Simulated)",
                address="Beach Road Sector 4, Kakinada",
                district="Kakinada",
                latitude=16.9891,
                longitude=82.2475,
                capacity=600,
                occupancy=110,
                facilities_json=json.dumps(["Cyclone-Rated Roof", "Solar Power", "First Aid", "Drinking Water"]),
                status="Open",
                contact_phone="Demo Shelter Desk +91-884-000-103",
                is_simulated=True,
            ),
            Shelter(
                name="Hyderabad South Relief Transit Camp (Simulated)",
                address="LB Nagar Community Complex, Hyderabad",
                district="Hyderabad",
                latitude=17.3457,
                longitude=78.5522,
                capacity=350,
                occupancy=40,
                facilities_json=json.dumps(["Drinking Water", "Medical Desk", "Wheelchair Access"]),
                status="Open",
                contact_phone="Demo Shelter Desk +91-40-000-104",
                is_simulated=True,
            ),
        ]
        db.add_all(shelters)
        db.flush()

    # 6. Vehicles
    if db.query(Vehicle).count() == 0:
        vehicles = [
            Vehicle(
                vehicle_code="RB-VJA-01",
                name="Inflatable Flood Rescue Boat 01 (Simulated)",
                vehicle_type="Rescue Boat",
                status="Available",
                current_lat=16.5193,
                current_lng=80.6305,
                delivery_status="Standby at Vijayawada Depot",
                is_simulated=True,
            ),
            Vehicle(
                vehicle_code="RT-VJA-02",
                name="Heavy Relief Supply Truck 02 (Simulated)",
                vehicle_type="Relief Truck",
                status="Available",
                current_lat=16.5210,
                current_lng=80.6350,
                delivery_status="Standby at Vijayawada Depot",
                is_simulated=True,
            ),
            Vehicle(
                vehicle_code="MV-VJA-03",
                name="Mobile Medical & Triage Van 03 (Simulated)",
                vehicle_type="Medical Van",
                status="Available",
                current_lat=16.5080,
                current_lng=80.6420,
                delivery_status="Standby at Central Hospital Hub",
                is_simulated=True,
            ),
            Vehicle(
                vehicle_code="RT-VSP-04",
                name="Coastal Cyclone Utility Truck 04 (Simulated)",
                vehicle_type="Relief Truck",
                status="Available",
                current_lat=17.7118,
                current_lng=83.3019,
                delivery_status="Standby at Visakhapatnam Hub",
                is_simulated=True,
            ),
        ]
        db.add_all(vehicles)
        db.flush()

    # 7. Emergency Contacts Directory
    if db.query(EmergencyContact).count() == 0:
        contacts = [
            EmergencyContact(
                category="disaster_management",
                organization_name="National Emergency Response System (ERSS India)",
                phone="112",
                alt_phone="1078 (NDMA)",
                jurisdiction="All India (Official Helpline)",
                source="Ministry of Home Affairs / NDMA Public Directory",
                verification_date="2026-01-15",
                is_demo=False,
            ),
            EmergencyContact(
                category="fire",
                organization_name="Fire & Emergency Services Helpline",
                phone="101",
                alt_phone="112",
                jurisdiction="All India (Official Helpline)",
                source="National Emergency Directory",
                verification_date="2026-01-15",
                is_demo=False,
            ),
            EmergencyContact(
                category="ambulance",
                organization_name="Emergency Medical Ambulance Service (EMRI)",
                phone="108",
                alt_phone="102",
                jurisdiction="Andhra Pradesh / Telangana / India",
                source="State Health Mission Public Directory",
                verification_date="2026-01-15",
                is_demo=False,
            ),
            EmergencyContact(
                category="police",
                organization_name="Police Emergency Control Room",
                phone="100",
                alt_phone="112",
                jurisdiction="All India (Official Helpline)",
                source="National Emergency Directory",
                verification_date="2026-01-15",
                is_demo=False,
            ),
            EmergencyContact(
                category="water_rescue",
                organization_name="Krishna Basin Flood & Boat Rescue Desk (DEMO)",
                phone="+91-866-555-0199",
                alt_phone="1077 (District Control)",
                jurisdiction="Vijayawada & Krishna Riverbank (Demo Unit)",
                source="ResQNet Hackathon Demo Seed",
                verification_date="2026-12-01",
                is_demo=True,
            ),
            EmergencyContact(
                category="hospitals",
                organization_name="Vijayawada Emergency Trauma Triage Desk (DEMO)",
                phone="+91-866-555-0144",
                alt_phone="108",
                jurisdiction="NTR District (Demo Unit)",
                source="ResQNet Hackathon Demo Seed",
                verification_date="2026-12-01",
                is_demo=True,
            ),
        ]
        db.add_all(contacts)
        db.flush()

    # 8. Volunteers (personal phone masked)
    if db.query(Volunteer).count() == 0:
        volunteers = [
            Volunteer(
                full_name="Karthikeya V.",
                phone_masked="+91-98***-**210",
                skills_json=json.dumps(["Swift-Water Boat Rescue", "Telugu", "English", "First Aid"]),
                availability="Available",
                task_status="Standby",
                district="NTR / Krishna",
            ),
            Volunteer(
                full_name="Dr. Meera N.",
                phone_masked="+91-97***-**445",
                skills_json=json.dumps(["Emergency Triage", "Hindi", "Telugu", "English"]),
                availability="Available",
                task_status="Standby",
                district="NTR / Krishna",
            ),
            Volunteer(
                full_name="Arjun S.",
                phone_masked="+91-99***-**881",
                skills_json=json.dumps(["Logistics Packing", "Drone Mapping", "Hindi", "English"]),
                availability="Available",
                task_status="Standby",
                district="Visakhapatnam",
            ),
        ]
        db.add_all(volunteers)
        db.flush()

    # 9. Initial Alerts (clearly labeled official vs ai_estimate vs simulated)
    if db.query(Alert).count() == 0:
        alerts = [
            Alert(
                alert_code="ALT-SIM-001",
                title="Simulated Heavy Rainfall & Krishna River Rise Watch",
                message="DEMO MODE: Heavy rainfall simulation active for Vijayawada low-lying riverside wards. Prepare emergency kits and follow shelter advisories.",
                message_te="డెమో మోడ్: విజయవాడ లోతట్టు ప్రాంతాలలో భారీ వర్షపాతం మరియు కృష్ణా నది నీటి మట్టం పెరుగుదల అంచనా.",
                message_hi="डेमो मोड: विजयवाड़ा के निचले इलाकों में भारी वर्षा और कृष्णा नदी के जल स्तर में वृद्धि की चेतावनी।",
                hazard_type="flood",
                severity="high",
                source_type="simulated",
                source_name="ResQNet Simulation Feed (DEMO MODE)",
                area_name="Vijayawada Low-Lying Wards",
                latitude=16.5062,
                longitude=80.6480,
                radius_km=12.0,
                is_active=True,
            ),
            Alert(
                alert_code="ALT-AI-002",
                title="AI Estimate: Coastal Squall & High Wind Risk",
                message="AI ESTIMATE: Gusty coastal winds expected along Kakinada coastline over next 12 hours. Secure loose roofs and monitor official IMD bulletins.",
                message_te="AI అంచనా: కాకినాడ తీరప్రాంతంలో రాబోయే 12 గంటల్లో బలమైన గాలులు వీచే అవకాశం ఉంది.",
                message_hi="AI अनुमान: अगले 12 घंटों में काकीनाडा तट पर तेज हवाओं और तूफान का जोखिम है।",
                hazard_type="cyclone",
                severity="medium",
                source_type="ai_estimate",
                source_name="ResQNet Weather & Risk Agents",
                area_name="Kakinada Coastline",
                latitude=16.9891,
                longitude=82.2475,
                radius_km=25.0,
                is_active=True,
            ),
            Alert(
                alert_code="ALT-OFF-003",
                title="Official Preparedness Reminder: Monsoon Drainage Safety",
                message="OFFICIAL GUIDANCE REFERENCE: Avoid walking or driving through moving floodwater; keep emergency helpline 112 accessible.",
                message_te="అధికారిక సూచన: వరద నీటిలో నడవకండి లేదా వాహనాలు నడపకండి; అత్యవసర నంబర్ 112 అందుబాటులో ఉంచుకోండి.",
                message_hi="आधिकारिक निर्देश: बहते बाढ़ के पानी में न चलें और न ही वाहन चलाएं; आपातकालीन नंबर 112 पास रखें।",
                hazard_type="flood",
                severity="advisory",
                source_type="official",
                source_name="NDMA Monsoon Safety Reference (Cached)",
                area_name="Andhra Pradesh & Telangana",
                latitude=16.8000,
                longitude=80.8000,
                radius_km=80.0,
                is_active=True,
            ),
        ]
        db.add_all(alerts)
        db.flush()

    # 10. Initial Sample Incidents & Routes
    if db.query(Incident).count() == 0:
        loc1 = Location(
            name="Krishnalanka Low-Lying Colony (Simulated)",
            address="Krishnalanka Bund Road, Vijayawada",
            district="NTR / Krishna",
            state="Andhra Pradesh",
            latitude=16.5015,
            longitude=80.6392,
            is_simulated=True,
            confirmed_by_user=True,
        )
        loc2 = Location(
            name="Auto Nagar Industrial Sector (Simulated)",
            address="Auto Nagar Block C, Vijayawada",
            district="NTR / Krishna",
            state="Andhra Pradesh",
            latitude=16.4982,
            longitude=80.6745,
            is_simulated=True,
            confirmed_by_user=True,
        )
        db.add_all([loc1, loc2])
        db.flush()

        inc1 = Incident(
            report_code="RESQ-1001",
            title="Flooding near Krishnalanka Bund Road (Demo)",
            original_text="మా కాలనీలో వరద నీరు ఇళ్లలోకి వస్తోంది, బోటు సహాయం కావాలి.",
            translated_text="Flood water is entering houses in our colony, boat rescue assistance needed.",
            original_language="te",
            hazard_type="flood",
            urgency="high",
            status="verified",
            verification_state="verified",
            source_channel="web",
            is_simulated=True,
            reporter_name="Suresh Babu (Demo)",
            affected_population_estimate=120,
            assistance_requested="Rescue boat, drinking water, medical check",
            confidence_score=0.91,
            missing_info_json=json.dumps([]),
            location_id=loc1.id,
        )
        inc2 = Incident(
            report_code="RESQ-1002",
            title="Electrical warehouse smoke alert (Demo)",
            original_text="Heavy smoke reported near Auto Nagar warehouse unit 4.",
            translated_text="Heavy smoke reported near Auto Nagar warehouse unit 4.",
            original_language="en",
            hazard_type="fire",
            urgency="medium",
            status="reported",
            verification_state="unverified",
            source_channel="web",
            is_simulated=True,
            reporter_name="Ramesh K. (Demo)",
            affected_population_estimate=25,
            assistance_requested="Fire tender inspection",
            confidence_score=0.82,
            missing_info_json=json.dumps(["Exact warehouse gate number"]),
            location_id=loc2.id,
        )
        db.add_all([inc1, inc2])
        db.flush()

        db.add_all([
            HazardClassification(
                incident_id=inc1.id,
                hazard_type="flood",
                sub_type="urban_riverine_flood",
                confidence=0.91,
                classifier_source="rule_based",
                indicators_json=json.dumps(["వరద", "flood water", "boat rescue"]),
            ),
            RiskAssessment(
                incident_id=inc1.id,
                risk_score=82.0,
                severity_level="high",
                affected_population_estimate=120,
                infrastructure_risk="high",
                accessibility_score=0.45,
                vulnerability_score=0.78,
                recommendations_json=json.dumps([
                    "Deploy flood rescue boat",
                    "Allocate potable drinking water and ORS packs",
                    "Alert Vijayawada Municipal High School Shelter",
                ]),
                is_simulated=True,
            ),
            IncidentTimeline(
                incident_id=inc1.id,
                event_type="incident_reported",
                actor="Citizen Portal (Demo)",
                title="Flood emergency reported in Telugu",
                description="Initial report received and translated to English; saved to database.",
                created_at=datetime.now(timezone.utc),
            ),
            IncidentTimeline(
                incident_id=inc2.id,
                event_type="incident_reported",
                actor="Citizen Portal (Demo)",
                title="Smoke/fire alert submitted",
                description="Awaiting location & responder verification.",
                created_at=datetime.now(timezone.utc),
            ),
            Route(
                route_code="RTE-SIM-01",
                incident_id=inc1.id,
                origin_name="Vijayawada Central Relief Depot (Simulated)",
                origin_lat=16.5193,
                origin_lng=80.6305,
                dest_name="Krishnalanka Bund Road (Simulated)",
                dest_lat=16.5015,
                dest_lng=80.6392,
                waypoints_json=json.dumps([[16.5193, 80.6305], [16.5110, 80.6345], [16.5015, 80.6392]]),
                road_closures_json=json.dumps([{"road": "Old Canal Underpass", "reason": "Waterlogging (Simulated)", "lat": 16.5065, "lng": 80.6360}]),
                status="Recommended",
                notes="Avoid Old Canal Underpass due to simulated waterlogging; use MG Road elevated corridor.",
                is_simulated=True,
            ),
        ])

    db.commit()
