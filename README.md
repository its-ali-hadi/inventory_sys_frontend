# 📦 Inventory Management System (Vue 3 + Node.js)

A production-grade, full-stack Inventory Management and Point of Sale (POS) system designed for efficiency and ease of use. This solution features a modern Vue 3 frontend and a robust Node.js/Express backend with MongoDB integration, supporting offline capabilities (designed for local network deployment).

---

## 🚀 Features

### 🖥️ Frontend (Vue 3 + Vite)
*   **Modern Dashboard**: Interactive UI for monitoring sales, stock levels, and daily performance.
*   **Point of Sale (POS)**: Fast checkout system with barcode scanning support and quick-add functionality.
*   **Product Management**: CRUD operations for inventory items with categories, pricing, and stock tracking.
*   **Visual Reporting**: Beautiful charts and graphs visualizing sales trends.
*   **Responsive Design**: Optimized for desktops and tablets.
*   **Notification Center**: Alerts for low stock, expired products, and inactive items.

### ⚙️ Backend (Node.js + Express)
*   **Robust API**: RESTful endpoints managing products, sales, settings, and statistics.
*   **Database Integration**: MongoDB via Mongoose for flexible data modeling.
*   **Receipt Generation**: Automatic generation of PNG receipts for sales using HTML5 Canvas authentication.
*   **PDF Reports**: Automated weekly and monthly sales reports generated using PDFKit.
*   **Inventory Tracking**: Smart notifications for low inventory and product expiration.
*   **profit/Loss Analysis**: Real-time calculation of profits based on cost (Buy Price) vs. revenue (Sell Price).

## 📸 Screenshots

| Dashboard | Point of Sale |
|:---:|:---:|
| ![soon ...](./screenshots/dashboard.png) | ![soon ...](./screenshots/pos.png) |

| Products List | Reports |
|:---:|:---:|
| ![soon ...](./screenshots/products.png) | ![soon ...](./screenshots/reports.png) |

---

## 🛠 Tech Stack

### Frontend
- **Framework**: [Vue.js 3](https://vuejs.org/) (Composition API)
- **Build Tool**: [Vite](https://vitejs.dev/)
- **Routing**: Vue Router 4
- **HTTP Client**: Axios
- **Styling**: CSS / Tailwind (inferred)

### Backend
- **Runtime**: [Node.js](https://nodejs.org/)
- **Framework**: [Express.js](https://expressjs.com/)
- **Database**: [MongoDB](https://www.mongodb.com/)
- **ORM**: Mongoose
- **Utilities**:
    - `pdfkit` (PDF Generation)
    - `canvas` (Image manipulation/Receipts)
    - `multer` / `express-fileupload` (File Uploads)

---

## 🏗 Architecture Overview

The project follows a decoupled **Client-Server Architecture**:

1.  **Frontend Layer**: A Single Page Application (SPA) built with Vue 3. It runs independently and consumes backend APIs via HTTP/REST.
2.  **API Layer**: An Express.js server that handles business logic, validates requests, and serves static resources (images/fonts).
3.  **Data Layer**: MongoDB database storing `Products`, `Sales`, and `Settings`.

```mermaid
graph TD
    User[User / Client] <-->|HTTP Requests| Vue[Vue 3 Frontend]
    Vue <-->|JSON API| Express[Express Backend]
    Express <-->|Mongoose Models| DB[(MongoDB)]
    Express -->|Generates| PDF["Reports (PDF)"]
    Express -->|Generates| PNG["Receipts (PNG)"]
```

---

## 📂 Folder Structure

```text
e:/projects/inv-system-vue
├── backend/                  # API Server & Business Logic
│   ├── models/               # Mongoose Schemas (Product, Sale, Setting)
│   ├── public/               # Static Assets (Fonts, Uploaded Images)
│   ├── utils/                # Helper functions
│   ├── server.js             # Entry point & Route definitions
│   ├── config.json           # App-specific configurations
│   └── .env                  # Environment variables
│
└── frontend/                 # UI Client
    ├── src/
    │   ├── components/       # Reusable UI Components
    │   ├── router/           # Route definitions
    │   ├── App.vue           # Root Component
    │   └── main.js           # Entry point
    └── vite.config.js        # Vite Configuration
```

---

## 🔌 API Endpoints

### 📦 Products
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/products` | List products with filters (category, q, minQty) |
| `GET` | `/api/products/:id` | Get single product details |
| `POST` | `/api/products` | Create or merge product |
| `PUT` | `/api/products/:id` | Update product |
| `DELETE` | `/api/products/:id` | Delete product |

### 💰 Sales & POS
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/sales/quick` | Quick sell single item (decrement qty) |
| `POST` | `/api/cart/checkout` | Checkout entire cart |
| `GET` | `/receipt/:id` | Generate PNG receipt for sale |
| `GET` | `/api/sales` | List recent sales history |

### 📊 Reports & Stats
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/stats` | Aggregate info (top selling) |
| `GET` | `/api/notifications` | Alerts (low stock, expired) |
| `GET` | `/api/profit` | Profit/Loss calculations |
| `GET` | `/reports/week` | Download Weekly PDF Report |
| `GET` | `/reports/month` | Download Monthly PDF Report |

---

## 💾 Database Schema

**Product Collection (`products`)**
*   `id`: Unique Identifier
*   `name`: Product Name
*   `category`: Category Name
*   `priceIn`: Cost Price
*   `priceOut`: Selling Price
*   `qty`: Current Stock Quantity
*   `expiryDate`: Expiration timestamp
*   `barcode`: Barcode string

**Sale Collection (`sales`)**
*   `id`: Sale ID
*   `items`: Array of products sold
*   `total`: Total transaction value
*   `date`: Timestmap
*   `paymentMethod`: Cash/Card

---

## 🚀 Installation & Setup

### Prerequisites
*   Node.js (v18+)
*   MongoDB (Local or Atlas URL)

### 1️⃣ Backend Setup
```bash
cd backend

# Install dependencies
npm install

# Configure Environment
# Create .env file based on .env.example
# Required vars: PORT, MONGOURL, CORS_URL

# Start Server
node server.js
```

### 2️⃣ Frontend Setup
```bash
cd frontend

# Install dependencies
npm install

# Start Development Server
npm run dev
```

The frontend will verify connection to `http://localhost:<PORT>` defined in your backend configuration.

---

## 🛡 Security, Performance & Scaling

*   **Offline/Local Focus**: The application is explicitly configured for offline-first or local network usage (`cors` origin limiting).
*   **Performance**: backend uses `lean()` queries in Mongoose where possible (e.g., Reports endpoints) for faster read performance.
*   **Scaling**: The architecture is stateless (except for DB). To scale, deploy multiple instances of the backend behind a load balancer and use a managed MongoDB Atlas cluster.
*   **Media**: Images and generated PDFs are currently stored/served locally. For cloud scaling, consider moving `public/` storage to AWS S3.
