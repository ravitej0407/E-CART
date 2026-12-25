// ================= ECART APPLICATION SCRIPT (FASTAPI + MYSQL INTEGRATED) ================= //

// Automatically use same-origin when served by FastAPI, or localhost:8000 when opened via file://
const API_BASE =
    window.location.protocol === "file:" || !window.location.host
        ? "http://127.0.0.1:8000"
        : window.location.origin;

// Global State
let currentCart = {};
let currentUser = null;
let currentToken = null;
let currentAddress = null;
let otpTimerInterval = null;
let generatedOtp = null;
let catalogBySlug = {}; // slug -> { id, slug, name, price, unit, image_url }
let backendOnline = false;

// ================= HELPERS ================= //
function slugify(text) {
    return (text || "")
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

function getAuthHeaders(extra = {}) {
    const headers = { "Content-Type": "application/json", ...extra };
    if (currentToken) {
        headers["Authorization"] = `Bearer ${currentToken}`;
    }
    return headers;
}

async function apiRequest(path, options = {}) {
    const res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers: getAuthHeaders(options.headers || {}),
    });
    const isJson = (res.headers.get("content-type") || "").includes("application/json");
    const data = isJson ? await res.json() : null;
    if (!res.ok) {
        const msg = (data && (data.detail || data.message)) || `Request failed (${res.status})`;
        const err = new Error(msg);
        err.status = res.status;
        err.data = data;
        throw err;
    }
    return data;
}

// ================= INITIALIZATION ================= //
document.addEventListener("DOMContentLoaded", async () => {
    initTheme();
    initAddress();
    initUser();
    initCart();
    setupEventListeners();
    setupCards();
    await bootstrapFromBackend();
});

async function bootstrapFromBackend() {
    try {
        const health = await apiRequest("/api/health");
        backendOnline = Boolean(health && health.db_connected);
        if (!backendOnline) {
            return;
        }

        // Load catalog mapping (real MySQL product IDs) and serviceable areas in parallel
        await Promise.all([loadCatalogIndex(), loadServiceAreas()]);

        // Re-tag DOM cards with MySQL product IDs
        enrichCardsWithDbIds();

        // If user has a saved token, validate session & hydrate DB-backed cart/address
        if (currentToken) {
            try {
                const me = await apiRequest("/api/auth/me");
                currentUser = {
                    id: me.id,
                    name: me.name,
                    phone: me.phone,
                    email: me.email,
                    loggedIn: true,
                };
                localStorage.setItem("ecart_user", JSON.stringify(currentUser));
                updateUserWidget();
                await Promise.all([fetchServerAddresses(), fetchServerCart()]);
            } catch (authErr) {
                if (authErr.status === 401) {
                    clearLocalSession();
                }
            }
        }
    } catch (_err) {
        // Backend not running right now; storefront continues working with localStorage fallback
        backendOnline = false;
    }
}

async function loadCatalogIndex() {
    const data = await apiRequest("/api/products?limit=300");
    catalogBySlug = {};
    (data.items || []).forEach((item) => {
        catalogBySlug[item.slug] = item;
    });
}

async function loadServiceAreas() {
    const areas = await apiRequest("/api/service-areas");
    const select = document.getElementById("locAreaSelect");
    if (!select || !Array.isArray(areas) || areas.length === 0) return;

    const prevValue = (currentAddress && currentAddress.area) || select.value;
    select.innerHTML = areas
        .map(
            (a) =>
                `<option value="${a.area_name}" data-pincode="${a.pincode}">${a.area_name}, ${a.city}</option>`
        )
        .join("");

    if (prevValue) {
        select.value = prevValue;
    }
}

function enrichCardsWithDbIds() {
    document.querySelectorAll(".card").forEach((card) => {
        const titleEl = card.querySelector("h3");
        const name = titleEl ? titleEl.innerText.trim() : "";
        const slug = slugify(name);
        const match = catalogBySlug[slug];
        if (match) {
            card.setAttribute("data-product-id", String(match.id));
            card.setAttribute("data-slug", match.slug);
            card.setAttribute("data-id", String(match.id));
            const priceSpan = card.querySelector("span");
            if (priceSpan) {
                priceSpan.innerText = `₹${Math.round(Number(match.price))}`;
            }
        }
    });
    updateCartUI();
}

// ================= DARK MODE ================= //
function initTheme() {
    const savedTheme = localStorage.getItem("ecart_theme");
    const themeToggleBtn = document.getElementById("themeToggleBtn");

    if (savedTheme === "dark") {
        document.documentElement.classList.add("dark-mode");
        document.body.classList.add("dark-mode");
        if (themeToggleBtn) {
            themeToggleBtn.innerHTML = '<i class="bi bi-sun-fill" style="color: #f59e0b;"></i>';
            themeToggleBtn.title = "Switch to Light Mode";
        }
    } else {
        document.documentElement.classList.remove("dark-mode");
        document.body.classList.remove("dark-mode");
        if (themeToggleBtn) {
            themeToggleBtn.innerHTML = '<i class="bi bi-moon-stars-fill"></i>';
            themeToggleBtn.title = "Switch to Dark Mode";
        }
    }
}

function toggleTheme() {
    const isDark = document.body.classList.toggle("dark-mode");
    document.documentElement.classList.toggle("dark-mode", isDark);
    const themeToggleBtn = document.getElementById("themeToggleBtn");

    if (isDark) {
        localStorage.setItem("ecart_theme", "dark");
        if (themeToggleBtn) {
            themeToggleBtn.innerHTML = '<i class="bi bi-sun-fill" style="color: #f59e0b;"></i>';
            themeToggleBtn.title = "Switch to Light Mode";
        }
        showToast("Switched to Dark Mode", "bi-moon-stars-fill");
    } else {
        localStorage.setItem("ecart_theme", "light");
        if (themeToggleBtn) {
            themeToggleBtn.innerHTML = '<i class="bi bi-moon-stars-fill"></i>';
            themeToggleBtn.title = "Switch to Dark Mode";
        }
        showToast("Switched to Light Mode", "bi-sun-fill");
    }
}

// ================= LOCATION & ADDRESS MANAGEMENT ================= //
function initAddress() {
    const saved = localStorage.getItem("ecart_address");
    if (saved) {
        try {
            currentAddress = JSON.parse(saved);
        } catch (_e) {
            currentAddress = null;
        }
    }

    if (!currentAddress) {
        currentAddress = {
            tag: "Home",
            flat: "Flat 402, Sunshine Apts",
            area: "Indiranagar",
            city: "Bengaluru",
            pincode: "560038",
        };
    }
    updateLocationDisplay();
}

async function fetchServerAddresses() {
    if (!backendOnline || !currentToken) return;
    try {
        const list = await apiRequest("/api/addresses");
        if (Array.isArray(list) && list.length > 0) {
            const addr = list.find((a) => a.is_default) || list[0];
            currentAddress = {
                id: addr.id,
                tag: addr.tag,
                flat: addr.flat_building,
                street: addr.street_landmark || "",
                area: addr.area_name,
                city: addr.city,
                pincode: addr.pincode,
            };
            localStorage.setItem("ecart_address", JSON.stringify(currentAddress));
            updateLocationDisplay();
        }
    } catch (_e) {
        // Keep cached address
    }
}

function updateLocationDisplay() {
    const locDisplay = document.getElementById("currentLocationDisplay");
    if (locDisplay && currentAddress) {
        const icon = currentAddress.tag === "Work" ? "💼" : currentAddress.tag === "Other" ? "📍" : "🏠";
        const shortArea = currentAddress.area || "Select Location";
        const shortFlat = currentAddress.flat ? `${currentAddress.flat}, ` : "";
        locDisplay.innerHTML = `<strong>${icon} ${currentAddress.tag}</strong> - ${shortFlat}${shortArea}`;
    }
}

function openLocationModal() {
    const modal = document.getElementById("locationModal");
    const overlay = document.getElementById("overlay");
    if (modal && overlay) {
        if (currentAddress) {
            const flatInput = document.getElementById("locFlatInput");
            const streetInput = document.getElementById("locStreetInput");
            const areaSelect = document.getElementById("locAreaSelect");
            const pincodeInput = document.getElementById("locPincodeInput");

            if (flatInput) flatInput.value = currentAddress.flat || "";
            if (streetInput) streetInput.value = currentAddress.street || "";
            if (areaSelect && currentAddress.area) areaSelect.value = currentAddress.area;
            if (pincodeInput) pincodeInput.value = currentAddress.pincode || "";

            selectAddressTag(currentAddress.tag || "Home");
        }
        modal.classList.add("show");
        overlay.classList.add("show");
    }
}

function closeLocationModal() {
    const modal = document.getElementById("locationModal");
    if (modal) modal.classList.remove("show");
    checkCloseOverlay();
}

function selectAddressTag(tag) {
    document.querySelectorAll(".tag-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.getAttribute("data-tag") === tag);
    });
}

async function saveAddressForm(e) {
    if (e) e.preventDefault();

    const flat = document.getElementById("locFlatInput")?.value.trim() || "";
    const street = document.getElementById("locStreetInput")?.value.trim() || "";
    const areaSelect = document.getElementById("locAreaSelect");
    const area = areaSelect?.value || "Indiranagar";
    const selectedOption = areaSelect?.options[areaSelect.selectedIndex];
    const defaultPin = selectedOption?.getAttribute("data-pincode") || "560038";
    const pincode = document.getElementById("locPincodeInput")?.value.trim() || defaultPin;

    let activeTag = "Home";
    const activeBtn = document.querySelector(".tag-btn.active");
    if (activeBtn) {
        activeTag = activeBtn.getAttribute("data-tag") || "Home";
    }

    if (!flat && !street) {
        showToast("Please enter house/flat or street details", "bi-exclamation-circle");
        return;
    }

    currentAddress = {
        tag: activeTag,
        flat: flat,
        street: street,
        area: area,
        city: "Bengaluru",
        pincode: pincode,
    };

    if (backendOnline && currentToken) {
        try {
            const saved = await apiRequest("/api/addresses", {
                method: "POST",
                body: JSON.stringify({
                    tag: activeTag,
                    flat_building: flat || street,
                    street_landmark: street,
                    area_name: area,
                    city: "Bengaluru",
                    pincode: pincode,
                    is_default: true,
                }),
            });
            currentAddress.id = saved.id;
        } catch (err) {
            showToast(err.message || "Could not save address to server", "bi-exclamation-circle");
        }
    }

    localStorage.setItem("ecart_address", JSON.stringify(currentAddress));
    updateLocationDisplay();
    closeLocationModal();
    showToast(`Delivery location set to ${activeTag} (${area})!`, "bi-geo-alt-fill");
}

function detectLocationGPS() {
    const btn = document.getElementById("gpsDetectBtn");
    if (btn) btn.innerHTML = '<i class="bi bi-arrow-repeat spin"></i> Locating you...';

    if ("geolocation" in navigator) {
        navigator.geolocation.getCurrentPosition(
            () => {
                setTimeout(() => {
                    const flatInput = document.getElementById("locFlatInput");
                    const areaSelect = document.getElementById("locAreaSelect");
                    const pincodeInput = document.getElementById("locPincodeInput");

                    if (flatInput) flatInput.value = "Current Location (GPS)";
                    if (areaSelect) areaSelect.value = "Indiranagar";
                    if (pincodeInput) pincodeInput.value = "560038";

                    if (btn) btn.innerHTML = '<i class="bi bi-crosshair"></i> Use Current Location (GPS)';
                    showToast("Location detected via GPS!", "bi-check-circle-fill");
                }, 600);
            },
            () => {
                setTimeout(() => {
                    const flatInput = document.getElementById("locFlatInput");
                    const areaSelect = document.getElementById("locAreaSelect");
                    if (flatInput) flatInput.value = "Detected near Metro Pillar 124";
                    if (areaSelect) areaSelect.value = "Indiranagar";
                    if (btn) btn.innerHTML = '<i class="bi bi-crosshair"></i> Use Current Location (GPS)';
                    showToast("Location detected: Indiranagar, Bengaluru", "bi-geo-alt-fill");
                }, 600);
            },
            { timeout: 5000 }
        );
    } else {
        if (btn) btn.innerHTML = '<i class="bi bi-crosshair"></i> Use Current Location (GPS)';
        showToast("Location set to Indiranagar, Bengaluru", "bi-geo-alt-fill");
    }
}

// ================= LOGIN & USER PROFILE (OTP + SESSION TOKEN) ================= //
function initUser() {
    currentToken = localStorage.getItem("ecart_token");
    const saved = localStorage.getItem("ecart_user");
    if (saved) {
        try {
            currentUser = JSON.parse(saved);
        } catch (_e) {
            currentUser = null;
        }
    }
    updateUserWidget();
}

function clearLocalSession() {
    currentUser = null;
    currentToken = null;
    localStorage.removeItem("ecart_user");
    localStorage.removeItem("ecart_token");
    updateUserWidget();
    window.dispatchEvent(new CustomEvent("ecart:auth-changed", { detail: { user: null, token: null } }));
}

function updateUserWidget() {
    const userWidget = document.getElementById("userWidget");
    if (!userWidget) return;

    if (currentUser && currentUser.loggedIn) {
        const initials = currentUser.name ? currentUser.name.charAt(0).toUpperCase() : "U";
        userWidget.innerHTML = `
            <button class="user-profile-btn" onclick="toggleUserDropdown(event)">
                <div class="user-avatar-badge">${initials}</div>
                <span>${currentUser.name || "Customer"}</span>
                <i class="bi bi-chevron-down" style="font-size:12px;"></i>
            </button>
            <div id="userMenuDropdown" class="user-menu-dropdown">
                <div class="user-menu-item" style="font-weight:700; color:var(--brand-purple);">
                    <i class="bi bi-person-badge"></i> +91 ${currentUser.phone || "9876543210"}
                </div>
                <div class="user-menu-divider"></div>
                <div class="user-menu-item" onclick="openLocationModal(); toggleUserDropdown();">
                    <i class="bi bi-geo-alt"></i> My Addresses
                </div>
                <div class="user-menu-item" onclick="window.location.href='orders.html';">
                    <i class="bi bi-receipt-cutoff"></i> My Order History
                </div>
                <div class="user-menu-item" onclick="window.location.href='analytics.html';">
                    <i class="bi bi-bar-chart-line"></i> Analytics Dashboard
                </div>
                <div class="user-menu-item" onclick="openCart(); toggleUserDropdown();">
                    <i class="bi bi-bag-check"></i> My Cart
                </div>
                <div class="user-menu-divider"></div>
                <div class="user-menu-item logout" onclick="logoutUser()">
                    <i class="bi bi-box-arrow-right"></i> Logout
                </div>
            </div>
        `;
    } else {
        userWidget.innerHTML = `
            <button class="login-btn" onclick="openLogin()">
                <i class="bi bi-person-circle"></i>
                <span>Login</span>
            </button>
        `;
    }
}

function toggleUserDropdown(e) {
    if (e) e.stopPropagation();
    const dropdown = document.getElementById("userMenuDropdown");
    if (dropdown) dropdown.classList.toggle("show");
}

function openLogin() {
    const modal = document.getElementById("loginModal");
    const overlay = document.getElementById("overlay");
    if (modal && overlay) {
        resetLoginForm();
        modal.classList.add("show");
        overlay.classList.add("show");
    }
}

function closeLogin() {
    const modal = document.getElementById("loginModal");
    if (modal) modal.classList.remove("show");
    clearInterval(otpTimerInterval);
    checkCloseOverlay();
}

function resetLoginForm() {
    const step1 = document.getElementById("loginStep1");
    const step2 = document.getElementById("loginStep2");
    if (step1) step1.style.display = "flex";
    if (step2) step2.style.display = "none";

    const phoneInput = document.getElementById("loginPhoneInput");
    const nameInput = document.getElementById("loginNameInput");
    if (phoneInput) phoneInput.value = "";
    if (nameInput) nameInput.value = "";

    generatedOtp = null;
    clearOtpBoxes();
    clearOtpError();
}

function clearOtpBoxes() {
    document.querySelectorAll(".otp-box").forEach((b) => {
        b.value = "";
        b.classList.remove("otp-error");
    });
}

function ensureOtpErrorElement() {
    const step2 = document.getElementById("loginStep2");
    if (!step2) return null;

    let errorEl = document.getElementById("otpErrorMsg");
    if (!errorEl) {
        errorEl = document.createElement("p");
        errorEl.id = "otpErrorMsg";
        errorEl.className = "otp-error-msg";
        errorEl.style.display = "none";
        const otpInputs = step2.querySelector(".otp-inputs");
        if (otpInputs && otpInputs.nextSibling) {
            step2.insertBefore(errorEl, otpInputs.nextSibling);
        } else {
            step2.appendChild(errorEl);
        }
    }

    return errorEl;
}

async function sendOtpNotification(phone, code) {
    if (!code) {
        showToast(`OTP sent to +91 ${phone}`, "bi-chat-dots-fill");
        return;
    }

    // Prefer a real OS/browser push notification so the OTP appears outside the page.
    if (typeof window !== "undefined" && "Notification" in window) {
        try {
            let permission = Notification.permission;
            if (permission === "default") {
                permission = await Notification.requestPermission();
            }
            if (permission === "granted") {
                const notif = new Notification("eCart Verification OTP", {
                    body: `Your OTP for +91 ${phone} is ${code}. Valid for 5 minutes.`,
                    icon: "i/ecart-logo.svg",
                    tag: "ecart-otp",
                    renotify: true,
                });
                notif.onclick = () => {
                    window.focus();
                    notif.close();
                };
                showToast("OTP sent as a notification! Check your notifications.", "bi-bell-fill");
                return;
            }
        } catch (_err) {
            // Fall through to floating toast notification if OS notifications are unavailable
        }
    }

    // Fallback: floating toast notification (kept visible longer so user can read & enter it)
    showToast(`Your OTP is ${code}`, "bi-bell-fill", 10000);
}

function showOtpError(message) {
    const errorEl = ensureOtpErrorElement();
    if (errorEl) {
        errorEl.innerHTML = `<i class="bi bi-exclamation-triangle-fill"></i> ${message}`;
        errorEl.style.display = "flex";
    }
    document.querySelectorAll(".otp-box").forEach((b) => {
        b.classList.remove("otp-error");
        // Force reflow so shake animation replays on repeated wrong attempts
        void b.offsetWidth;
        b.classList.add("otp-error");
    });
}

function clearOtpError() {
    const errorEl = document.getElementById("otpErrorMsg");
    if (errorEl) {
        errorEl.style.display = "none";
        errorEl.innerText = "";
    }
    document.querySelectorAll(".otp-box").forEach((b) => b.classList.remove("otp-error"));
}

async function handleContinuePhone() {
    const phoneInput = document.getElementById("loginPhoneInput");
    const nameInput = document.getElementById("loginNameInput");
    const phone = phoneInput ? phoneInput.value.replace(/\D/g, "") : "";
    const name = nameInput ? nameInput.value.trim() : "";

    if (!phone || phone.length < 10) {
        showToast("Please enter a valid 10-digit phone number", "bi-exclamation-circle");
        if (phoneInput) phoneInput.focus();
        return;
    }

    let otpCode = String(Math.floor(1000 + Math.random() * 9000));
    if (backendOnline) {
        try {
            const resp = await apiRequest("/api/auth/request-otp", {
                method: "POST",
                body: JSON.stringify({ phone, name: name || null }),
            });
            otpCode = resp && resp.demo_otp ? String(resp.demo_otp) : null;
        } catch (err) {
            showToast(err.message || "Failed to generate OTP", "bi-exclamation-circle");
            return;
        }
    }

    generatedOtp = otpCode;

    const step1 = document.getElementById("loginStep1");
    const step2 = document.getElementById("loginStep2");
    const displayPhone = document.getElementById("displayOtpPhone");

    if (step1) step1.style.display = "none";
    if (step2) step2.style.display = "flex";
    if (displayPhone) displayPhone.innerText = `+91 ${phone}`;

    // Keep OTP boxes empty and deliver the OTP via notification (not inside the page modal)
    clearOtpBoxes();
    clearOtpError();

    const firstOtp = document.querySelector(".otp-box");
    if (firstOtp) firstOtp.focus();

    startOtpTimer();
    await sendOtpNotification(phone, generatedOtp);
}

function startOtpTimer() {
    let timeLeft = 30;
    const timerSpan = document.getElementById("otpCountdown");
    if (timerSpan) timerSpan.innerText = `${timeLeft}s`;

    clearInterval(otpTimerInterval);
    otpTimerInterval = setInterval(() => {
        timeLeft--;
        if (timerSpan) timerSpan.innerText = `${timeLeft}s`;
        if (timeLeft <= 0) {
            clearInterval(otpTimerInterval);
            if (timerSpan) timerSpan.innerText = "Resend Now";
        }
    }, 1000);
}

async function verifyAndLogin() {
    const phone = document.getElementById("loginPhoneInput")?.value.replace(/\D/g, "") || "";
    const name = document.getElementById("loginNameInput")?.value.trim() || "eCart Shopper";
    const otp = ["otp1", "otp2", "otp3", "otp4"]
        .map((id) => document.getElementById(id)?.value.trim() || "")
        .join("");

    clearOtpError();

    if (otp.length < 4) {
        showOtpError("OTP wrong");
        showToast("OTP wrong", "bi-exclamation-circle");
        return;
    }

    if (backendOnline) {
        try {
            const resp = await apiRequest("/api/auth/verify-otp", {
                method: "POST",
                body: JSON.stringify({ phone, otp, name }),
            });
            currentToken = resp.token;
            currentUser = {
                id: resp.user.id,
                name: resp.user.name,
                phone: resp.user.phone,
                email: resp.user.email,
                loggedIn: true,
            };
            localStorage.setItem("ecart_token", currentToken);
            localStorage.setItem("ecart_user", JSON.stringify(currentUser));

            // Push any guest cart items into MySQL cart before fetching merged cart
            await syncGuestCartToServer();
            await Promise.all([fetchServerAddresses(), fetchServerCart()]);
        } catch (err) {
            const msg = err.status === 400 && /otp|invalid/i.test(err.message || "")
                ? "OTP wrong"
                : err.message || "OTP wrong";
            showOtpError(msg);
            showToast(msg, "bi-exclamation-circle");
            return;
        }
    } else {
        if (!generatedOtp || otp !== generatedOtp) {
            showOtpError("OTP wrong");
            showToast("OTP wrong", "bi-exclamation-circle");
            return;
        }
        currentUser = { name, phone: phone || "9876543210", loggedIn: true };
        localStorage.setItem("ecart_user", JSON.stringify(currentUser));
    }

    generatedOtp = null;
    updateUserWidget();
    closeLogin();
    window.dispatchEvent(new CustomEvent("ecart:auth-changed", { detail: { user: currentUser, token: currentToken } }));
    showToast(`Welcome, ${currentUser.name}! Logged in successfully`, "bi-check-circle-fill");
}

async function logoutUser() {
    if (backendOnline && currentToken) {
        try {
            await apiRequest("/api/auth/logout", { method: "POST" });
        } catch (_e) {
            // Proceed clearing client session regardless
        }
    }
    clearLocalSession();
    showToast("Logged out successfully", "bi-box-arrow-right");
}

// ================= CART SYSTEM (LOCAL + MYSQL SYNC) ================= //
function initCart() {
    const saved = localStorage.getItem("ecart_cart");
    if (saved) {
        try {
            currentCart = JSON.parse(saved);
        } catch (_e) {
            currentCart = {};
        }
    }
    updateCartUI();
}

function saveCart() {
    localStorage.setItem("ecart_cart", JSON.stringify(currentCart));
    updateCartUI();
}

function applyServerCart(serverCart) {
    const nextCart = {};
    (serverCart.items || []).forEach((item) => {
        const key = String(item.product_id);
        nextCart[key] = {
            id: key,
            product_id: item.product_id,
            slug: item.slug,
            name: item.name,
            price: Number(item.price),
            image: item.image_url,
            unit: item.unit || "",
            qty: Number(item.quantity),
        };
    });
    currentCart = nextCart;
    saveCart();
}

async function fetchServerCart() {
    if (!backendOnline || !currentToken) return;
    try {
        const serverCart = await apiRequest("/api/cart");
        applyServerCart(serverCart);
    } catch (_e) {
        // Keep local cache
    }
}

async function syncGuestCartToServer() {
    if (!backendOnline || !currentToken) return;
    const entries = Object.values(currentCart);
    for (const item of entries) {
        try {
            await apiRequest("/api/cart/items", {
                method: "POST",
                body: JSON.stringify({
                    product_id: item.product_id || null,
                    product_slug: item.slug || slugify(item.name),
                    product_name: item.name,
                    quantity: item.qty,
                }),
            });
        } catch (_e) {
            // Skip unmatched items silently
        }
    }
}

function updateCartUI() {
    let totalItems = 0;
    let subtotal = 0;

    for (const id in currentCart) {
        const item = currentCart[id];
        totalItems += item.qty;
        subtotal += item.price * item.qty;
    }

    const badge = document.getElementById("cartCountBadge");
    if (badge) badge.innerText = totalItems;

    document.querySelectorAll(".card").forEach((card) => {
        const titleEl = card.querySelector("h3");
        const itemId = card.getAttribute("data-id") || (titleEl ? titleEl.innerText.trim() : "");
        const itemSlug = card.getAttribute("data-slug") || slugify(titleEl ? titleEl.innerText : "");
        const addBtn = card.querySelector("button");

        if (addBtn) {
            const match =
                currentCart[itemId] ||
                Object.values(currentCart).find(
                    (c) => (c.slug && c.slug === itemSlug) || (titleEl && c.name === titleEl.innerText.trim())
                );
            if (match && match.qty > 0) {
                addBtn.innerText = `Added (${match.qty})`;
            } else {
                addBtn.innerText = "Add";
            }
        }
    });

    renderCartDrawer(totalItems, subtotal);
}

async function addToCart(item) {
    if (backendOnline && currentToken) {
        try {
            const serverCart = await apiRequest("/api/cart/items", {
                method: "POST",
                body: JSON.stringify({
                    product_id: item.product_id || null,
                    product_slug: item.slug || slugify(item.name),
                    product_name: item.name,
                    quantity: 1,
                }),
            });
            applyServerCart(serverCart);
            showToast(`Added ${item.name} to cart`, "bi-bag-plus-fill");
            return;
        } catch (_err) {
            // Fallback to local update if network blips
        }
    }

    if (!currentCart[item.id]) {
        currentCart[item.id] = {
            id: item.id,
            product_id: item.product_id || null,
            slug: item.slug || slugify(item.name),
            name: item.name,
            price: item.price,
            image: item.image,
            unit: item.unit || "",
            qty: 1,
        };
    } else {
        currentCart[item.id].qty += 1;
    }
    saveCart();
    showToast(`Added ${item.name} to cart`, "bi-bag-plus-fill");
}

async function updateItemQty(itemId, delta) {
    const item = currentCart[itemId];
    if (!item) return;
    const nextQty = item.qty + delta;

    if (backendOnline && currentToken && item.product_id) {
        try {
            const serverCart = await apiRequest(`/api/cart/items/${item.product_id}`, {
                method: "PATCH",
                body: JSON.stringify({ quantity: Math.max(0, nextQty) }),
            });
            applyServerCart(serverCart);
            if (nextQty <= 0) {
                showToast("Item removed from cart", "bi-trash");
            }
            return;
        } catch (_err) {
            // Fallback to local update
        }
    }

    item.qty = nextQty;
    if (item.qty <= 0) {
        delete currentCart[itemId];
        showToast("Item removed from cart", "bi-trash");
    }
    saveCart();
}

function openCart() {
    const drawer = document.getElementById("cartDrawer");
    const overlay = document.getElementById("overlay");
    if (drawer && overlay) {
        drawer.classList.add("open");
        overlay.classList.add("show");
    }
}

function closeCart() {
    const drawer = document.getElementById("cartDrawer");
    if (drawer) drawer.classList.remove("open");
    checkCloseOverlay();
}

function renderCartDrawer(totalItems, subtotal) {
    const body = document.getElementById("cartDrawerBody");
    const footer = document.getElementById("cartDrawerFooter");
    const countTitle = document.getElementById("drawerCartCount");

    if (countTitle) countTitle.innerText = `(${totalItems} items)`;
    if (!body || !footer) return;

    if (totalItems === 0) {
        body.innerHTML = `
            <div class="cart-empty-state">
                <i class="bi bi-cart-x"></i>
                <h4>Your Cart is Empty</h4>
                <p>Add some delicious snacks, fresh groceries, or essentials to get started.</p>
                <button class="continue" style="width:200px;" onclick="closeCart()">Start Shopping</button>
            </div>
        `;
        footer.style.display = "none";
        return;
    }

    footer.style.display = "block";
    let itemsHtml = "";

    for (const id in currentCart) {
        const item = currentCart[id];
        const safeId = id.replace(/'/g, "\\'");
        itemsHtml += `
            <div class="cart-item-row">
                <img src="${item.image}" class="cart-item-thumb" alt="${item.name}">
                <div class="cart-item-details">
                    <div class="cart-item-title">${item.name}</div>
                    <div class="cart-item-price">₹${item.price} <span style="font-size:11px;color:var(--text-muted);font-weight:normal;">${item.unit}</span></div>
                </div>
                <div class="cart-item-qty">
                    <button onclick="updateItemQty('${safeId}', -1)">-</button>
                    <span>${item.qty}</span>
                    <button onclick="updateItemQty('${safeId}', 1)">+</button>
                </div>
            </div>
        `;
    }

    body.innerHTML = itemsHtml;

    const handling = 5;
    const delivery = subtotal > 199 ? 0 : 25;
    const grandTotal = subtotal + handling + delivery;

    const subtotalEl = document.getElementById("cartBillSubtotal");
    const deliveryEl = document.getElementById("cartBillDelivery");
    const totalEl = document.getElementById("cartBillTotal");

    if (subtotalEl) subtotalEl.innerText = `₹${subtotal}`;
    if (deliveryEl) {
        deliveryEl.innerHTML =
            delivery === 0 ? '<span style="color:var(--accent-green);">FREE</span>' : `₹${delivery}`;
    }
    if (totalEl) totalEl.innerText = `₹${grandTotal}`;
}

async function checkoutCart() {
    const entries = Object.values(currentCart);
    const totalItems = entries.reduce((sum, item) => sum + item.qty, 0);

    if (totalItems === 0) {
        showToast("Your cart is empty!", "bi-exclamation-circle");
        return;
    }

    if (backendOnline) {
        if (!currentToken) {
            closeCart();
            openLogin();
            showToast("Please login via OTP to place your order", "bi-person-circle");
            return;
        }

        try {
            const addrSnapshot = currentAddress
                ? `${currentAddress.tag} - ${currentAddress.flat || ""}${currentAddress.street ? ", " + currentAddress.street : ""}, ${currentAddress.area}, ${currentAddress.city || "Bengaluru"} ${currentAddress.pincode || "560038"}`
                : "Indiranagar, Bengaluru 560038";

            const order = await apiRequest("/api/orders/checkout", {
                method: "POST",
                body: JSON.stringify({
                    address_id: currentAddress?.id || null,
                    delivery_address_snapshot: addrSnapshot,
                    delivery_area_name: currentAddress?.area || "Indiranagar",
                    payment_method: "cod",
                    items: entries.map((item) => ({
                        product_id: item.product_id || null,
                        product_slug: item.slug || slugify(item.name),
                        product_name: item.name,
                        quantity: item.qty,
                    })),
                }),
            });
            showToast(
                `Order ${order.order_number} placed! Arriving in 10 mins`,
                "bi-check2-circle"
            );
            currentCart = {};
            saveCart();
            closeCart();
            return;
        } catch (err) {
            showToast(err.message || "Checkout failed. Please try again.", "bi-exclamation-circle");
            return;
        }
    }

    const addr = currentAddress ? `${currentAddress.tag} (${currentAddress.area})` : "your address";
    showToast(`Order Placed! Arriving in 10 mins at ${addr}`, "bi-check2-circle");
    currentCart = {};
    saveCart();
    closeCart();
}

// ================= SETUP CARD LISTENERS & SIZING ================= //
function setupCards() {
    document.querySelectorAll(".card").forEach((card, index) => {
        const img = card.querySelector("img");
        const title = card.querySelector("h3");
        const priceSpan = card.querySelector("span");
        const unit = card.querySelector("p:not(.desc)");
        const existingBtn = card.querySelector("button");

        const itemName = title ? title.innerText.trim() : `Item ${index}`;
        const itemId = card.getAttribute("data-id") || itemName;
        const itemSlug = card.getAttribute("data-slug") || slugify(itemName);
        card.setAttribute("data-id", itemId);
        card.setAttribute("data-slug", itemSlug);

        let price = 199;
        if (priceSpan) {
            const raw = priceSpan.innerText.replace(/[^0-9]/g, "");
            if (raw) price = parseInt(raw, 10);
        }

        const imgSrc = img ? img.getAttribute("src") : "i/1.png";
        const unitText = unit ? unit.innerText.trim() : "";

        if (existingBtn) {
            existingBtn.onclick = (e) => {
                e.stopPropagation();
                const dbIdAttr = card.getAttribute("data-product-id");
                const dbId = dbIdAttr ? parseInt(dbIdAttr, 10) : null;
                addToCart({
                    id: dbId ? String(dbId) : itemId,
                    product_id: dbId,
                    slug: card.getAttribute("data-slug") || itemSlug,
                    name: itemName,
                    price: price,
                    image: imgSrc,
                    unit: unitText,
                });
            };
        }
    });

    updateCartUI();
}

// ================= LIVE SEARCH FILTER ================= //
function handleSearch(query) {
    const q = query.toLowerCase().trim();
    const cards = document.querySelectorAll(".card");

    cards.forEach((card) => {
        const title = card.querySelector("h3")?.innerText.toLowerCase() || "";
        const desc = card.querySelector(".desc")?.innerText.toLowerCase() || "";

        if (!q || title.includes(q) || desc.includes(q)) {
            card.style.display = "flex";
        } else {
            card.style.display = "none";
        }
    });

    document.querySelectorAll(".container").forEach((section) => {
        const visibleCards = section.querySelectorAll(
            ".card[style*='display: flex'], .card:not([style*='display: none'])"
        );
        if (q && visibleCards.length === 0) {
            section.style.display = "none";
        } else {
            section.style.display = "block";
        }
    });
}

// ================= EVENT LISTENERS & OVERLAY ================= //
function setupEventListeners() {
    document.querySelectorAll(".search-input").forEach((input) => {
        input.addEventListener("input", (e) => handleSearch(e.target.value));
        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                handleSearch(e.target.value);
            }
        });
    });

    document.querySelectorAll(".search-button").forEach((btn) => {
        btn.addEventListener("click", () => {
            const input = btn.parentElement.querySelector(".search-input");
            if (input) handleSearch(input.value);
        });
    });

    const overlay = document.getElementById("overlay");
    if (overlay) {
        overlay.onclick = () => {
            closeLogin();
            closeLocationModal();
            closeCart();
        };
    }

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            closeLogin();
            closeLocationModal();
            closeCart();
            const dropdown = document.getElementById("userMenuDropdown");
            if (dropdown) dropdown.classList.remove("show");
        }
    });

    document.addEventListener("click", (e) => {
        const dropdown = document.getElementById("userMenuDropdown");
        if (dropdown && !e.target.closest("#userWidget")) {
            dropdown.classList.remove("show");
        }
    });

    const otpBoxes = document.querySelectorAll(".otp-box");
    otpBoxes.forEach((box, i) => {
        box.addEventListener("input", () => {
            clearOtpError();
            if (box.value.length === 1 && i < otpBoxes.length - 1) {
                otpBoxes[i + 1].focus();
            }
        });
        box.addEventListener("keydown", (e) => {
            if (e.key === "Backspace" && !box.value && i > 0) {
                otpBoxes[i - 1].focus();
            }
        });
    });
}

function checkCloseOverlay() {
    const isLoginOpen = document.getElementById("loginModal")?.classList.contains("show");
    const isLocOpen = document.getElementById("locationModal")?.classList.contains("show");
    const isCartOpen = document.getElementById("cartDrawer")?.classList.contains("open");

    if (!isLoginOpen && !isLocOpen && !isCartOpen) {
        const overlay = document.getElementById("overlay");
        if (overlay) overlay.classList.remove("show");
    }
}

// ================= TOAST NOTIFICATION HELPER ================= //
function showToast(message, iconClass = "bi-check-circle-fill", durationMs = 3200) {
    let toast = document.getElementById("globalToast");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "globalToast";
        toast.className = "toast-msg";
        document.body.appendChild(toast);
    }

    toast.innerHTML = `<i class="bi ${iconClass}"></i> <span>${message}</span>`;
    toast.classList.add("show");

    clearTimeout(toast.timeoutId);
    toast.timeoutId = setTimeout(() => {
        toast.classList.remove("show");
    }, durationMs);
}
