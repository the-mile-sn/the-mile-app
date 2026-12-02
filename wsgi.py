from app import application, initialize

# Test environment: renewal notification scheduler is deliberately disabled.
# Keep database initialization and the WSGI application unchanged.
initialize()

# Optional synthetic data only on the explicitly isolated validation service.
import os
if os.environ.get("TM_TEAM_REPORTS_DEMO") == "1":
    from app import connect
    from team_reports_demo import seed
    with connect() as c:
        seed(c)
