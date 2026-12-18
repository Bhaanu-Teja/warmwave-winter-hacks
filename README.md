# WarmWave — AI Cold-Wave Relief & Shelter Coordinator

Built for **Winter Hacks (Bharat Builds Tour — WeMakeDevs x AWS Builder Center)**.

## Problem & Solution
Severe winter cold waves and dense fog create urgent risks for vulnerable communities, daily-wage workers, and travelers. **WarmWave** connects citizens, donors, volunteers, and night shelters on a serverless AWS platform with live weather risk scoring, AI triage, and shelter matching.

## AWS Serverless Architecture

```mermaid
flowchart LR
    U[Citizen / Volunteer Browser] -->|HTTPS| AMP[AWS Amplify - Next.js]
    AMP -->|REST/JSON| APIGW[Amazon API Gateway HTTP API]
    APIGW --> L1[Lambda: RadarFunction]
    APIGW --> L2[Lambda: ItemsFunction]
    APIGW --> L3[Lambda: UploadUrlFunction]
    L1 -->|Live Weather| OM[Open-Meteo API]
    L2 -->|Read/Write| DDB[(Amazon DynamoDB)]
    L2 -->|AI Triage| BR[Amazon Bedrock - Nova Micro]
    L3 -->|Pre-signed URL| S3[(Amazon S3 Media Bucket)]
    U -.->|Direct PUT Photo| S3
```

### AWS Services Used
- **AWS SAM (`backend/template.yaml`)**: Infrastructure as Code for reproducible deployments.
- **Amazon API Gateway (HTTP API)**: Serverless REST endpoints with CORS.
- **AWS Lambda (Python 3.13)**: `RadarFunction`, `ItemsFunction`, and `UploadUrlFunction`.
- **Amazon DynamoDB (`WarmWaveTable`)**: On-demand NoSQL storage with `EntityTypeIndex` GSI.
- **Amazon S3 (`WarmWaveMediaBucket`)**: Direct browser photo uploads via pre-signed URLs.
- **Amazon Bedrock (`amazon.nova-micro-v1:0`)**: AI urgency classification, categorization, and dispatch summaries (with deterministic fallback).
- **AWS Amplify**: Static Next.js frontend hosting (`output: "export"`).

## API Endpoints
- `GET /health` — Service health check
- `GET /radar` — Live temperature, humidity, wind, fog detection, and Cold-Wave Risk Level across 6 Indian cities
- `GET /items?type=NEED|DONATION|SHELTER` — List items from DynamoDB
- `POST /items` — Create a Need, Donation, or Shelter with AI triage and automatic shelter matching
- `PATCH /items/{id}` — Update dispatch status (`OPEN` -> `MATCHED` -> `DISPATCHED` -> `COMPLETED`)
- `POST /seed` — Populate sample shelters, needs, and donations
- `POST /upload-url` — Generate S3 pre-signed PUT/GET URLs for item photos

## Run Locally
### 1. Backend (Local Lambda Simulator)
```powershell
cd backend
pip install -r src/requirements.txt
python local_server.py
```

### 2. Frontend
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000` and enter `http://127.0.0.1:8000` in the API URL bar.

### 3. Run Unit Tests
```powershell
python -m unittest discover -s backend/tests -v
```

## Deploy to AWS
```powershell
cd backend
sam build
sam deploy --stack-name warmwave-backend --region us-east-1 --s3-bucket <your-s3-bucket> --capabilities CAPABILITY_IAM
```
