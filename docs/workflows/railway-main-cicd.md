# Railway: deploy backend and frontend from `main`

This repository already runs `Backend CI` and `Frontend CI` on every push to `main`. Connect both Railway services to the same GitHub repository, select `main` for each service, and turn on **Wait for CI** so a failed GitHub Actions workflow prevents deployment.

## One-time Railway setup

Create both services in the same Railway project and environment. Connect each service's Source to `hienpham0344/AlgoLearner`, and deploy the staged settings.

| Setting | `backend` service | `frontend` service |
| --- | --- | --- |
| Root Directory | `/backend` | `/frontend` |
| GitHub branch | `main` | `main` |
| Autodeploy | Enabled | Enabled |
| Wait for CI | Enabled | Enabled |
| Watch Paths | `/backend/**` | `/frontend/**` |
| Port | `PORT=8080` | `PORT=8080` |

The frontend service uses `frontend/Dockerfile` and `frontend/Caddyfile`. Set its `BACKEND_UPSTREAM` variable to `backend.railway.internal:8080` when the backend service is named `backend`. If the service has another name, use `<service-name>.railway.internal:8080`. Do not include a URL scheme in `BACKEND_UPSTREAM`.

Set the backend's database, authentication, and mail variables from `backend/.env.example` in Railway Variables. Keep secrets out of Git. Add a public domain to the frontend service. A public backend domain is optional because Caddy forwards `/api/*` to the private backend service.

## What happens on a push

1. A push to `main` starts both existing GitHub Actions workflows.
2. Railway waits for the workflows to finish. A failed workflow skips deployment.
3. Railway deploys the backend when `/backend/**` changes and the frontend when `/frontend/**` changes.
4. The frontend public domain serves the React app and forwards `/api/*` to the backend over Railway private networking.

## Verify

After a push, confirm both GitHub Actions checks pass. In Railway, inspect the relevant service's Deployments tab and match its commit SHA to the push. Open `https://<frontend-domain>/api/v1/status`, then test a page refresh and login. If the API path fails, check that both services are in the same Railway project/environment, `BACKEND_UPSTREAM` names the backend service correctly, and the backend listens on port 8080.

Railway configuration is applied in the dashboard: the repository files alone do not enable GitHub autodeploy or Wait for CI. The Railway account must be connected to a GitHub user with contributor access to this repository.
