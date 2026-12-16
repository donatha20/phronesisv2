# Phronesis

**A Christian Mentorship and Discipleship Platform**

## Overview

Phronesis is a web-based platform designed to support Christian mentorship and discipleship through structured spiritual growth, guided devotional studies, and meaningful mentor-mentee relationships.

The platform provides approved members with tools to engage in daily devotionals, record personal reflections, set and track growth goals, share prayer requests, communicate with assigned mentors, and manage mentorship sessions. It also provides role-based access and governance for mentees, mentors, curators, and administrators.

## Key Features

### 1. Authentication and User Management
- Google and email/password authentication.
- Account registration and approval workflows.
- Role-based access control for mentees, mentors, curators, and administrators.
- Secure session-based authentication.

### 2. Devotionals and Spiritual Growth
- Daily devotional content and guided studies.
- Personal reflections and reading progress tracking.
- Personal growth goals and milestones.
- Mentor feedback and progress tracking.

### 3. Prayer Requests
- Private prayer requests.
- Prayer requests shared exclusively with assigned mentors.
- Community prayer requests.

### 4. Mentorship Management
- Mentor and mentee assignments.
- Mentorship relationship management.
- Scheduling and management of mentorship sessions.
- Session agendas, notes, and follow-up action items.

### 5. Notifications and Content Management
- Notifications for relevant activities and updates.
- Curator-managed devotional content.
- Centralized management of platform resources.

### 6. Google Integrations
- Google OAuth for authentication.
- Google Calendar for session scheduling.
- Google Meet for online mentorship sessions.
- Google Drive for file management and document access.

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| Backend | Django 6 |
| API | Django REST Framework |
| Database | PostgreSQL |
| Authentication | Google OAuth and Django Session Authentication |
| Session Storage | Django Database-backed Sessions |
| External Services | Google Calendar, Google Meet, Google Drive |

## System Architecture

Phronesis follows a decoupled frontend-backend architecture, with a React single-page application communicating with a Django REST API.

### Frontend

The frontend is built with React and TypeScript, using Vite as the development and build tool and Tailwind CSS for styling. It provides the user interface and communicates with backend API endpoints through credentialed HTTP requests.

### Backend

The backend is built with Django and Django REST Framework. It exposes RESTful API endpoints and organizes the application's domain functionality into modular Django apps, including:

- Accounts and user management
- Devotionals
- Growth and personal development
- Prayer requests
- Mentorship
- Mentorship sessions
- Notifications
- Library and media
- External integrations

### Authentication and Security

The application uses Django database-backed sessions for authentication rather than storing authentication tokens in browser storage.

Authenticated frontend requests use credentialed browser sessions, with CSRF protection applied to state-changing requests. Google OAuth is supported as an authentication provider.

## Project Structure

The project is organized into separate frontend and backend applications:

```text
phronesis/
├── frontend/       # React + TypeScript application
├── backend/        # Django REST API
└── README.md
```

*Note: The directory structure above represents the high-level architecture. Update it to reflect the actual repository structure where necessary.*

## Getting Started

### Prerequisites

Ensure the following are installed before setting up the project:

- Python
- Node.js and npm
- PostgreSQL
- Git

### Installation

Clone the repository:

```bash
git clone <repository-url>
cd phronesis
```

Follow the frontend and backend setup instructions in their respective directories.

### Environment Configuration

Configure the required environment variables for:

- PostgreSQL database connection.
- Django secret key and application settings.
- Frontend API base URL.
- Google OAuth credentials.
- Google Calendar and Drive integration credentials, where applicable.

Do not commit environment files containing secrets or credentials.

## Development

The frontend and backend run as separate applications during development. Start each application using its respective development commands and ensure the frontend is configured to communicate with the backend API.

## Security Considerations

- Authentication is managed through server-side Django sessions.
- CSRF protection is applied to state-changing API requests.
- Credentialed requests are used for authenticated frontend-backend communication.
- Sensitive credentials and environment variables should not be committed to version control.
- Access to platform resources is governed by user roles and permissions.

## License
