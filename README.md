# 🖥️ OS Simulator Studio

> A web-based simulator that lets you preview and interact with websites inside realistic operating system environments (**macOS**, **Windows 11**, **iPhone**, and **Samsung Galaxy**).

---

## 🌟 What Does This Project Do?

Imagine a virtual electronics store in your browser:
* You enter any website address (e.g. `google.com`, `wikipedia.org`, or a YouTube video).
* You can switch between different devices to see how the site looks on:
  * 🍎 **macOS Sonoma** (Top Apple menu bar, traffic-light window controls, and floating dock).
  * 🪟 **Windows 11** (Centered taskbar, Start menu, and Edge browser chrome).
  * 📱 **iPhone 16 Pro** (Dynamic Island, iOS status bar, bottom Safari bar, and interactive iOS keyboard).
  * 🤖 **Samsung Galaxy S24** (Punch-hole camera, One UI status bar, 3-button navigation, and Samsung keyboard).
* **Automatic Scaling**: Whether simulating an iPhone or a 4K desktop monitor, the simulator automatically scales to fit your laptop screen cleanly.
* **Website Unblocker**: Routes websites through a local middleman helper so sites that usually block embedding (like Google and Wikipedia) load smoothly.

---

## 🚀 Quick Start (Run It in 3 Easy Steps)

### Step 0: Prerequisites
Make sure you have **Node.js** installed on your computer.
*(If not, download and install it from [nodejs.org](https://nodejs.org/) — version 18 or newer).*

---

### Step 1: Install Dependencies
Open your terminal (PowerShell, Command Prompt, or Mac Terminal) in the project folder and run:

```bash
# 1. Install root tools
npm install

# 2. Install backend dependencies
cd server
npm install
cd ..

# 3. Install frontend dependencies
cd client
npm install
cd ..
```

---

### Step 2: Start the Project
You will need **two terminal windows**:

#### Terminal 1 (Start the Backend Server):
```bash
npm run server
```
*You will see:* `[OS Simulator Server] Running on http://localhost:3001`

#### Terminal 2 (Start the Frontend Web App):
```bash
npm run client
```
*You will see a link like:* `Local: http://localhost:5173/`

---

### Step 3: Open in Your Browser
Open your web browser (Chrome, Edge, Safari, or Firefox) and visit:
👉 **[http://localhost:5173](http://localhost:5173)**

That's it! You can now explore the simulator.

---

## 🎮 How to Use the Simulator

1. **Switch Operating Systems**: Click any of the OS buttons at the top:
   * **🍎 macOS**
   * **🪟 Windows 11**
   * **📱 iPhone**
   * **🤖 Samsung Galaxy**
2. **Visit a Website**:
   * Type any address into the URL bar (like `wikipedia.org`, `google.com`, or paste a YouTube video link) and press **Go** or Enter.
   * Or click one of the **Quick Test** links (`Wikipedia`, `YouTube Video`, `Google`, `Hacker News`).
3. **Try Phone Features**:
   * **Flip Screen**: Click the **Rotate** button in the bottom bar to switch between Portrait and Landscape mode.
   * **Virtual Keyboard**: Tap the address bar or the **Keyboard icon** to pop up the virtual iOS or Samsung software keyboard.
4. **Try Desktop Resolution Modes**:
   * On macOS or Windows 11, use the **Res** dropdown in the top bar to preview in **1080p Full HD**, **1440p 2K**, or **4K Ultra HD**. The auto-fit scaler will adjust the zoom automatically!

---

## 📁 Project Structure

```text
os_simulator/
├── client/              # Frontend React application (User Interface)
│   ├── src/
│   │   ├── components/
│   │   │   ├── shells/      # macOS, Windows, iPhone, Android UI wrappers
│   │   │   └── keyboards/   # Interactive iOS and Samsung software keyboards
│   │   ├── types/           # Device specifications and resolution presets
│   │   └── App.tsx          # Master controller and auto-fit scaler
├── server/              # Backend Express server (Proxy engine)
│   └── src/
│       ├── index.js         # Server routes and CORS configuration
│       └── proxy.js         # Unblocking middleman proxy & User-Agent spoofing
├── ACTIVITY_LOG.md      # Detailed progress diary of every change made
└── README.md            # You are here!
```

---

## 🛠️ Built With

* **Frontend**: [React](https://react.dev/), [TypeScript](https://www.typescriptlang.org/), [Vite](https://vitejs.dev/), [Tailwind CSS](https://tailwindcss.com/), [Lucide Icons](https://lucide.dev/)
* **Backend**: [Node.js](https://nodejs.org/), [Express](https://expressjs.com/), [Axios](https://axios-http.com/)

---

## 📝 License
Created as an introductory Computer Science exploration project. Feel free to use and learn from it!
