function openLogin(){
    document.getElementById("loginModal").classList.add("show");
    document.getElementById("overlay").classList.add("show");
}

function closeLogin(){
    document.getElementById("loginModal").classList.remove("show");
    document.getElementById("overlay").classList.remove("show");
}

document.getElementById("overlay").onclick = closeLogin;