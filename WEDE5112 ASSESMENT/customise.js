// === Global Constants ===
const CONTAINER_ID = 'car-container';
const CONTAINER = document.getElementById(CONTAINER_ID);

let currentModel = null; 
let currentFilename = 'Untitled.glb'; 

// Global state to store the color for each model's body (Car 3 removed)
const carColors = {
    'Untitled.glb': '#aaaaaa',        // Car 1 (GTR)
    'video/Untitled.glb': '#aaaaaa',  // Car 2 (Plane)
};

// 🛑 BLACKLIST: Names of parts we explicitly DO NOT want to change color.
// Added 'visor' and 'mirror' to be more comprehensive for glass/transparent parts.
const NON_BODY_MESH_KEYWORDS = [
    'window', 'glass', 'light', 'lamp', 'brake', 'tire', 
    'wheel', 'rim', 'screen', 'interior', 'chrome',
    'visor', 'mirror' // <-- Added for better window/glass filtering
]; 

// Define the material once for performance
const CarPaintMaterial = new THREE.MeshPhysicalMaterial({
    metalness: 0.2, 
    roughness: 0.6, 
    clearcoat: 1.0,         
    clearcoatRoughness: 0.1 
});

if (!CONTAINER) {
    console.error(`ERROR: HTML element with ID "${CONTAINER_ID}" not found. Cannot set up 3D scene.`);
} else {

    // === Scene, Camera, Renderer Setup ===
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x222222); 

    const width = CONTAINER.clientWidth;
    const height = CONTAINER.clientWidth * (9/16); 
    if (width > height) CONTAINER.style.height = `${height}px`;

    const camera = new THREE.PerspectiveCamera(
        75, 
        width / height, 
        0.1, 
        1000
    );
    
    camera.position.set(3, 2, 4); 

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    CONTAINER.appendChild(renderer.domElement);

    // === Lighting and Controls Setup ===
    const directionalLight = new THREE.DirectionalLight(0xffffff, 4); 
    directionalLight.position.set(5, 10, 7.5);
    scene.add(directionalLight);
    scene.add(new THREE.AmbientLight(0x404040, 5));

    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; 
    controls.dampingFactor = 0.05;
    controls.minDistance = 1;
    controls.maxDistance = 10;
    controls.maxPolarAngle = Math.PI / 2;

    // --- Utility functions (Disposal, Messages) ---

    function disposeMaterial(material) {
        if (!material) return;
        for (const key in material) {
            if (!material.hasOwnProperty(key)) continue;
            const value = material[key];
            if (value && value.isTexture) value.dispose();
        }
        material.dispose && material.dispose();
    }

    function disposeCurrentModel() {
        if (!currentModel) return;
        try {
            scene.remove(currentModel);
            currentModel.traverse(function (child) {
                if (child.isMesh) {
                    if (child.geometry) child.geometry.dispose();
                    if (child.material) {
                        const materials = Array.isArray(child.material) ? child.material : [child.material];
                        materials.forEach(mat => disposeMaterial(mat));
                    }
                }
            });
        } catch (e) {
            console.warn('customise.js: Error disposing previous model:', e);
        }
        currentModel = null;
    }

    function showContainerMessage(html) {
        let el = document.getElementById('car-message');
        if (!el) {
            el = document.createElement('div');
            el.id = 'car-message';
            el.style.cssText = `
                position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); 
                background: rgba(0,0,0,0.75); color: white; padding: 1rem 1.5rem; 
                border-radius: 8px; z-index: 1000; max-width: 90%; text-align: center; 
                font-size: 0.95rem; font-family: sans-serif;
            `;
            CONTAINER.style.position = CONTAINER.style.position || 'relative';
            CONTAINER.appendChild(el);
        }
        el.innerHTML = html;
    }

    function hideContainerMessage() {
        const el = document.getElementById('car-message');
        if (el) el.remove();
    }
    
    if (location.protocol === 'file:') {
        console.warn('customise.js: Page opened via file:// — some assets may fail to load. Serve the folder with a local HTTP server.');
    }

    // === COLOR CUSTOMIZATION LOGIC (Universal) ===
    window.setCarBodyColor = function(filename, newColorHex) {
        carColors[filename] = newColorHex;

        if (currentFilename !== filename || !currentModel) {
            return; 
        }

        CarPaintMaterial.color.set(newColorHex);

        currentModel.traverse((child) => {
            if (child.isMesh) {
                
                // Convert mesh name to lowercase for reliable comparison
                const meshNameLower = child.name.toLowerCase();
                
                // CHECK BLACKLIST: If the name contains any keyword, skip it.
                const isNonBodyPart = NON_BODY_MESH_KEYWORDS.some(keyword => 
                    meshNameLower.includes(keyword)
                );

                if (!isNonBodyPart) {
                    // This is a body part, so we apply the new material
                    if (Array.isArray(child.material)) {
                        const newMaterialArray = child.material.map(() => CarPaintMaterial);
                        child.material = newMaterialArray;
                    } else {
                        child.material = CarPaintMaterial;
                    }
                    child.material.needsUpdate = true;
                } 
            }
        });
        console.log(`Color set to ${newColorHex} for all body parts of ${filename}.`);
    }

    // === Model Loading Function (No change) ===
    const gltfLoader = new THREE.GLTFLoader();

    function loadSingleGLB(filename) {
        currentFilename = filename;
        const url = filename;
        
        console.log(`customise.js: Attempting to fetch 3D model: "${url}"`);
        disposeCurrentModel();
        hideContainerMessage(); 

        const loader = gltfLoader; 
        
        fetch(url).then(response => {
            if (!response.ok) {
                console.error(`customise.js: Fetch for ${url} returned ${response.status} ${response.statusText}`);
                showContainerMessage(`Failed to fetch 3D Model: **${filename}**. Check the **file path** and **file name**.`);
                return null;
            }
            return response.arrayBuffer();
        }).then(arrayBuffer => {
            if (!arrayBuffer) return;
            
            loader.parse(arrayBuffer, '', function (gltf) {
                const model = gltf.scene;
                
                // Bounding Box Centering Logic 
                const box = new THREE.Box3().setFromObject(model);
                const center = box.getCenter(new THREE.Vector3());
                const size = box.getSize(new THREE.Vector3());
                
                model.position.sub(center); 
                
                const maxDim = Math.max(size.x, size.y, size.z);
                const scaleFactor = 2.0 / maxDim; 
                model.scale.set(scaleFactor, scaleFactor, scaleFactor);

                controls.target.set(0, 0, 0); 
                controls.update();

                scene.add(model);
                currentModel = model;
                
                // Apply the stored color
                window.setCarBodyColor(filename, carColors[filename]);

                console.log('customise.js: 3D Model successfully loaded and centered!');

                // Debug message: Check what meshes are loaded
                console.log(`--- Meshes in loaded model (${filename}) for Color Targeting ---`);
                model.traverse(child => {
                    if (child.isMesh) {
                        const isNonBodyPart = NON_BODY_MESH_KEYWORDS.some(keyword => 
                            child.name.toLowerCase().includes(keyword)
                        );
                        console.log(`Mesh Name: ${child.name} (Targeted: ${!isNonBodyPart})`);
                    }
                });
                console.log("-----------------------------------");
            }, function (err) {
                console.error(`customise.js: GLTF parse error for ${url}:`, err);
                showContainerMessage(`Failed to parse the file: **${filename}**. The GLB file may be invalid.`);
            });
        }).catch(err => {
            console.error(`customise.js: Network/fetch error for ${url}:`, err);
            showContainerMessage(`Network error for **${filename}**. Ensure you are serving the folder via HTTP (not file://).`);
        });
    }

    // Load the initial model
    loadSingleGLB(currentFilename);

    // === HTML CONTROL EVENT LISTENERS AND UI (Simplified for 2 cars) ===
    
    const colorInput1 = document.getElementById('color-car1');
    if (colorInput1) {
        colorInput1.value = carColors['Untitled.glb'];
        colorInput1.addEventListener('input', (event) => {
            window.setCarBodyColor('Untitled.glb', event.target.value);
        });
    }

    const colorInput2 = document.getElementById('color-car2');
    if (colorInput2) {
        colorInput2.value = carColors['video/Untitled.glb'];
        colorInput2.addEventListener('input', (event) => {
            window.setCarBodyColor('video/Untitled.glb', event.target.value);
        });
    }
    
    (function createModelSwitcher() {
        const panel = document.createElement('div');
        panel.style.cssText = `position: absolute; top: 12px; right: 12px; background: rgba(0,0,0,0.6); color: white; padding: 8px; border-radius: 6px; z-index: 1000; font-family: sans-serif; font-size: 13px;`;

        const btnCarRoot = document.createElement('button');
        btnCarRoot.textContent = 'Car 1 (GTR)';
        btnCarRoot.onclick = () => loadSingleGLB('Untitled.glb');

        const btnCarVideo = document.createElement('button');
        btnCarVideo.textContent = 'Car 2 (Plane)';
        btnCarVideo.onclick = () => loadSingleGLB('video/Untitled.glb');
        
        [btnCarRoot, btnCarVideo].forEach(b => {
            b.style.cssText = `background: #222; color: white; border: 1px solid #444; padding: 6px 8px; border-radius: 4px; cursor: pointer; margin-right: 6px;`;
        });

        panel.appendChild(btnCarRoot);
        panel.appendChild(btnCarVideo);
        CONTAINER.appendChild(panel);
    })();


    // === Animation loop and Resize Handlers ===
    function animate() {
        requestAnimationFrame(animate);
        controls.update(); 
        renderer.render(scene, camera);
    }
    animate();

    window.addEventListener("resize", () => {
        const newWidth = CONTAINER.clientWidth;
        const newHeight = newWidth * (9 / 16); 
        camera.aspect = newWidth / newHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(newWidth, newHeight);
    });
    
}
