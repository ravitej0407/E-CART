// ================= ZEPTO APPLICATION SCRIPT ================= //

// Global State
let currentCart = {};
let currentUser = null;
let currentAddress = null;
let otpTimerInterval = null;

// ================= INITIALIZATION ================= //
document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    initAddress();
    initUser();
    initCart();
    setupEventListeners();
    setupCards();
});

// ================= DARK MODE ================= //
function initTheme() {
    const savedTheme = localStorage.getItem("zepto_theme");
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
        localStorage.setItem("zepto_theme", "dark");
        if (themeToggleBtn) {
            themeToggleBtn.innerHTML = '<i class="bi bi-sun-fill" style="color: #f59e0b;"></i>';
            themeToggleBtn.title = "Switch to Light Mode";
        }
        showToast("Switched to Dark Mode", "bi-moon-stars-fill");
    } else {
        localStorage.setItem("zepto_theme", "light");
        if (themeToggleBtn) {
            themeToggleBtn.innerHTML = '<i class="bi bi-moon-stars-fill"></i>';
            themeToggleBtn.title = "Switch to Dark Mode";
        }
        showToast("Switched to Light Mode", "bi-sun-fill");
    }
}

// ================= LOCATION & ADDRESS MANAGEMENT ================= //
function initAddress() {
    const saved = localStorage.getItem("zepto_address");
    if (saved) {
        try {
            currentAddress = JSON.parse(saved);
        } catch (e) {
            currentAddress = null;
        }
    }

    if (!currentAddress) {
        currentAddress = {
            tag: "Home",
            flat: "Flat 402, Sunshine Apts",
            area: "Indiranagar",
            city: "Bengaluru",
            pincode: "560038"
        };
    }
    updateLocationDisplay();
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
        // Pre-fill fields if address exists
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
    const overlay = document.getElementById("overlay");
    if (modal) modal.classList.remove("show");
    checkCloseOverlay();
}

function selectAddressTag(tag) {
    document.querySelectorAll(".tag-btn").forEach(btn => {
        if (btn.getAttribute("data-tag") === tag) {
            btn.classList.add("active");
        } else {
            btn.classList.remove("active");
        }
    });
}

function saveAddressForm(e) {
    if (e) e.preventDefault();
    
    const flat = document.getElementById("locFlatInput")?.value.trim() || "";
    const street = document.getElementById("locStreetInput")?.value.trim() || "";
    const area = document.getElementById("locAreaSelect")?.value || "Indiranagar";
    const pincode = document.getElementById("locPincodeInput")?.value.trim() || "560038";
    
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
        pincode: pincode
    };

    localStorage.setItem("zepto_address", JSON.stringify(currentAddress));
    updateLocationDisplay();
    closeLocationModal();
    showToast(`Delivery location set to ${activeTag} (${area})!`, "bi-geo-alt-fill");
}

function detectLocationGPS() {
    const btn = document.getElementById("gpsDetectBtn");
    if (btn) btn.innerHTML = '<i class="bi bi-arrow-repeat spin"></i> Locating you...';

    if ("geolocation" in navigator) {
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                // In demo/web, auto-select nearest serviced hub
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
            (err) => {
                // Fallback simulation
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

// ================= LOGIN & USER PROFILE ================= //
function initUser() {
    const saved = localStorage.getItem("zepto_user");
    if (saved) {
        try {
            currentUser = JSON.parse(saved);
        } catch (e) {
            currentUser = null;
        }
    }
    updateUserWidget();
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
                <div class="user-menu-item" onclick="openCart(); toggleUserDropdown();">
                    <i class="bi bi-bag-check"></i> My Orders & Cart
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

    const otpBoxes = document.querySelectorAll(".otp-box");
    otpBoxes.forEach(b => b.value = "");
}

function handleContinuePhone() {
    const phoneInput = document.getElementById("loginPhoneInput");
    const phone = phoneInput ? phoneInput.value.trim() : "";

    if (!phone || phone.length < 10) {
        showToast("Please enter a valid 10-digit phone number", "bi-exclamation-circle");
        if (phoneInput) phoneInput.focus();
        return;
    }

    // Move to Step 2 (OTP)
    const step1 = document.getElementById("loginStep1");
    const step2 = document.getElementById("loginStep2");
    const displayPhone = document.getElementById("displayOtpPhone");

    if (step1) step1.style.display = "none";
    if (step2) step2.style.display = "flex";
    if (displayPhone) displayPhone.innerText = `+91 ${phone}`;

    // Auto-focus first OTP box
    const firstOtp = document.querySelector(".otp-box");
    if (firstOtp) {
        firstOtp.focus();
        // Prefill for convenience
        firstOtp.value = "1";
        const otp2 = document.getElementById("otp2");
        const otp3 = document.getElementById("otp3");
        const otp4 = document.getElementById("otp4");
        if (otp2) otp2.value = "2";
        if (otp3) otp3.value = "3";
        if (otp4) otp4.value = "4";
    }

    startOtpTimer();
    showToast("OTP sent to +91 " + phone, "bi-chat-dots-fill");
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

function verifyAndLogin() {
    const phone = document.getElementById("loginPhoneInput")?.value.trim() || "9876543210";
    const name = document.getElementById("loginNameInput")?.value.trim() || "Zepto Shopper";

    currentUser = {
        name: name,
        phone: phone,
        loggedIn: true
    };

    localStorage.setItem("zepto_user", JSON.stringify(currentUser));
    updateUserWidget();
    closeLogin();
    showToast(`Welcome, ${name}! Logged in successfully`, "bi-check-circle-fill");
}

function logoutUser() {
    currentUser = null;
    localStorage.removeItem("zepto_user");
    updateUserWidget();
    showToast("Logged out successfully", "bi-box-arrow-right");
}

// ================= CART SYSTEM & CARD SIZING INTERACTION ================= //
function initCart() {
    const saved = localStorage.getItem("zepto_cart");
    if (saved) {
        try {
            currentCart = JSON.parse(saved);
        } catch (e) {
            currentCart = {};
        }
    }
    updateCartUI();
}

function saveCart() {
    localStorage.setItem("zepto_cart", JSON.stringify(currentCart));
    updateCartUI();
}

function updateCartUI() {
    // Total Count
    let totalItems = 0;
    let subtotal = 0;

    for (let id in currentCart) {
        const item = currentCart[id];
        totalItems += item.qty;
        subtotal += item.price * item.qty;
    }

    // Update Header Badges
    const badge = document.getElementById("cartCountBadge");
    if (badge) badge.innerText = totalItems;

    // Synchronize card buttons on page without modifying layout
    document.querySelectorAll(".card").forEach(card => {
        const titleEl = card.querySelector("h3");
        const itemId = card.getAttribute("data-id") || (titleEl ? titleEl.innerText.trim() : "");
        const addBtn = card.querySelector("button");

        if (addBtn) {
            if (currentCart[itemId] && currentCart[itemId].qty > 0) {
                addBtn.innerText = `Added (${currentCart[itemId].qty})`;
            } else {
                addBtn.innerText = "Add";
            }
        }
    });

    renderCartDrawer(totalItems, subtotal);
}

function addToCart(item) {
    if (!currentCart[item.id]) {
        currentCart[item.id] = {
            id: item.id,
            name: item.name,
            price: item.price,
            image: item.image,
            unit: item.unit || "",
            qty: 1
        };
    } else {
        currentCart[item.id].qty += 1;
    }
    saveCart();
    showToast(`Added ${item.name} to cart`, "bi-bag-plus-fill");
}

function updateItemQty(itemId, delta) {
    if (!currentCart[itemId]) return;

    currentCart[itemId].qty += delta;
    if (currentCart[itemId].qty <= 0) {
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

    for (let id in currentCart) {
        const item = currentCart[id];
        itemsHtml += `
            <div class="cart-item-row">
                <img src="${item.image}" class="cart-item-thumb" alt="${item.name}">
                <div class="cart-item-details">
                    <div class="cart-item-title">${item.name}</div>
                    <div class="cart-item-price">₹${item.price} <span style="font-size:11px;color:var(--text-muted);font-weight:normal;">${item.unit}</span></div>
                </div>
                <div class="cart-item-qty">
                    <button onclick="updateItemQty('${id}', -1)">-</button>
                    <span>${item.qty}</span>
                    <button onclick="updateItemQty('${id}', 1)">+</button>
                </div>
            </div>
        `;
    }

    body.innerHTML = itemsHtml;

    // Calculations
    const handling = 5;
    const delivery = subtotal > 199 ? 0 : 25;
    const grandTotal = subtotal + handling + delivery;

    const subtotalEl = document.getElementById("cartBillSubtotal");
    const deliveryEl = document.getElementById("cartBillDelivery");
    const totalEl = document.getElementById("cartBillTotal");

    if (subtotalEl) subtotalEl.innerText = `₹${subtotal}`;
    if (deliveryEl) deliveryEl.innerHTML = delivery === 0 ? '<span style="color:var(--accent-green);">FREE</span>' : `₹${delivery}`;
    if (totalEl) totalEl.innerText = `₹${grandTotal}`;
}

function checkoutCart() {
    let totalItems = 0;
    for (let id in currentCart) totalItems += currentCart[id].qty;

    if (totalItems === 0) {
        showToast("Your cart is empty!", "bi-exclamation-circle");
        return;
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
        const desc = card.querySelector(".desc");
        const unit = card.querySelector("p:not(.desc)");
        const existingBtn = card.querySelector("button");

        const itemName = title ? title.innerText.trim() : `Item ${index}`;
        const itemId = card.getAttribute("data-id") || itemName;
        card.setAttribute("data-id", itemId);

        // Parse price
        let price = 199;
        if (priceSpan) {
            const raw = priceSpan.innerText.replace(/[^0-9]/g, "");
            if (raw) price = parseInt(raw, 10);
        }

        const imgSrc = img ? img.getAttribute("src") : "i/1.png";
        const unitText = unit ? unit.innerText.trim() : "";

        // Add button listener
        if (existingBtn) {
            existingBtn.onclick = (e) => {
                e.stopPropagation();
                addToCart({
                    id: itemId,
                    name: itemName,
                    price: price,
                    image: imgSrc,
                    unit: unitText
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
    let matchCount = 0;

    cards.forEach(card => {
        const title = card.querySelector("h3")?.innerText.toLowerCase() || "";
        const desc = card.querySelector(".desc")?.innerText.toLowerCase() || "";

        if (!q || title.includes(q) || desc.includes(q)) {
            card.style.display = "flex";
            matchCount++;
        } else {
            card.style.display = "none";
        }
    });

    // Also handle section containers if all cards hidden
    document.querySelectorAll(".container").forEach(section => {
        const visibleCards = section.querySelectorAll(".card[style*='display: flex'], .card:not([style*='display: none'])");
        if (q && visibleCards.length === 0) {
            section.style.display = "none";
        } else {
            section.style.display = "block";
        }
    });
}

// ================= EVENT LISTENERS & OVERLAY ================= //
function setupEventListeners() {
    // Search input listener
    const searchInputs = document.querySelectorAll(".search-input");
    searchInputs.forEach(input => {
        input.addEventListener("input", (e) => {
            handleSearch(e.target.value);
        });
        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                handleSearch(e.target.value);
            }
        });
    });

    const searchButtons = document.querySelectorAll(".search-button");
    searchButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            const input = btn.parentElement.querySelector(".search-input");
            if (input) handleSearch(input.value);
        });
    });

    // Overlay click closes all modals
    const overlay = document.getElementById("overlay");
    if (overlay) {
        overlay.onclick = () => {
            closeLogin();
            closeLocationModal();
            closeCart();
        };
    }

    // Escape key closes modals
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            closeLogin();
            closeLocationModal();
            closeCart();
            const dropdown = document.getElementById("userMenuDropdown");
            if (dropdown) dropdown.classList.remove("show");
        }
    });

    // Close user menu on clicking outside
    document.addEventListener("click", (e) => {
        const dropdown = document.getElementById("userMenuDropdown");
        if (dropdown && !e.target.closest("#userWidget")) {
            dropdown.classList.remove("show");
        }
    });

    // OTP auto-advance
    const otpBoxes = document.querySelectorAll(".otp-box");
    otpBoxes.forEach((box, i) => {
        box.addEventListener("input", (e) => {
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
function showToast(message, iconClass = "bi-check-circle-fill") {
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
    }, 3200);
}
