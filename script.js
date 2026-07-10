<script>
const links = document.querySelectorAll(".nav-links a");
const indicator = document.querySelector(".indicator");

function updateIndicator(el){
    indicator.style.width = el.offsetWidth + "px";
    indicator.style.left =
        el.offsetLeft - document.querySelector(".nav-links").scrollLeft + "px";
}

window.onload = () => {
    updateIndicator(document.querySelector(".active"));
};

links.forEach(link => {

    link.addEventListener("click",function(e){

        e.preventDefault();

        links.forEach(l=>l.classList.remove("active"));

        this.classList.add("active");

        updateIndicator(this);

    });

});
</script>