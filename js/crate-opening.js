import { Item } from './inventoryclasses.js';
import { user } from './user-state.js';
import { showNoAccountOverlay } from './no-account.js';
import { updateBalanceDisplay } from './update-displays.js';

if (!document.getElementById('balance')) {
    await new Promise((resolve) => {
        document.addEventListener('shared-elements-loaded', resolve, { once: true });
    });
}

const crates = {
    standard: { name: 'Standard', price: 5, range: [1, 6], image: 'images/standard.png' },
    hobbyist: { name: 'Hobbyist', price: 10, range: [7, 12], image: 'images/hobbyist.png' },
    specialist: { name: 'Specialist', price: 20, range: [13, 19], image: 'images/specialist.png' },
    legendary: { name: 'Legendary', price: 50, range: [20, 26], image: 'images/legendary.png' }
};

const rollAudio = new Audio('./audio/casespin.mp3');

const crateName = document.getElementById('crate-name');
const selectedCrate = new URLSearchParams(window.location.search).get('crate');
const openCrateButton = document.getElementById('open-crate-button');
const noFundsOverlay = document.getElementById('no-funds-overlay');
const depositOverlay = document.getElementById('deposit-overlay');

document.getElementById('close-no-funds-overlay').addEventListener('click', () => {
    noFundsOverlay.hidden = true;
});

document.getElementById('no-funds-deposit-button').addEventListener('click', () => {
    noFundsOverlay.hidden = true;
    depositOverlay.hidden = false;
});

if (selectedCrate && Object.hasOwn(crates, selectedCrate)) {
    const crate = crates[selectedCrate];
    crateName.textContent = crate.name;
    const crateImage = document.getElementById('crate-image');
    crateImage.src = crate.image;
    crateImage.alt = `${crate.name} crate`;
    document.getElementById('crate-price').textContent = `Price: $${crate.price.toFixed(2)}`;
    document.title = `${crate.name} Crate | CSTivi`;
    populateCrateShowcase(selectedCrate);
} else {
    crateName.textContent = 'Crate not found';
    document.getElementById('crate-image').hidden = true;
    openCrateButton.hidden = true;
    document.getElementById('crate-showcase').hidden = true;
    document.getElementById('crate-price').hidden = true;
}

async function populateCrateShowcase(crateId) {
    try {
        const response = await fetch('json/itemlist.json');
        if (!response.ok) {
            throw new Error('Could not load crate items');
        }

        const items = await response.json();
        const crate = crates[crateId];
        const [minId, maxId] = crate.range;
        const showcase = document.getElementById('crate-showcase');
        const crateItems = items.filter((item) => item.id >= minId && item.id <= maxId);

        if (crateItems.length === 0 || crateItems.some((item) => !Number.isFinite(item.chance) || item.chance < 0)) {
            throw new Error(`Invalid crate item chances for ${crate.name}`);
        }

        showcase.setAttribute('aria-label', `${crate.name} crate items`);
        showcase.replaceChildren(...crateItems.map((item) => {
            const itemElement = document.createElement('div');
            itemElement.className = 'crate-showcase-item';
            itemElement.title = item.name;

            const image = document.createElement('img');
            image.src = item.image;
            image.alt = item.name;

            const name = document.createElement('span');
            name.textContent = item.name;

            const chance = document.createElement('span');
            chance.className = 'crate-showcase-chance';
            chance.textContent = `Chance: ${new Intl.NumberFormat(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 4
            }).format(item.chance)}%`;

            itemElement.append(image, name, chance);
            return itemElement;
        }));

        openCrateButton.addEventListener('click', () => {
            if (!user) {
                showNoAccountOverlay();
                return;
            }

            if (user.balance < crate.price) {
                noFundsOverlay.hidden = false;
                return;
            }

            if (user.inventory.items.length >= 108) {
                window.alert('Your inventory is full. Sell an item before opening another crate.');
                return;
            }

            const winner = chooseItemByChance(crateItems);
            user.deduct(crate.price);
            updateBalanceDisplay(user);
            rollCrate(crateItems, winner);
            playSound(rollAudio);
        });
        openCrateButton.disabled = false;
    } catch (error) {
        console.error(error);
    }
}

function chooseItemByChance(items) {
    const totalChance = items.reduce((total, item) => total + item.chance, 0);
    if (!Number.isFinite(totalChance) || totalChance <= 0) {
        throw new Error('Crate item chances must have a positive total');
    }

    let roll = Math.random() * totalChance;
    for (const item of items) {
        roll -= item.chance;
        if (roll < 0) {
            return item;
        }
    }

    return items[items.length - 1];
}

function createRollCard(item) {
    const card = document.createElement('div');
    card.className = 'crate-roll-card';
    card.setAttribute('aria-hidden', 'true');

    const image = document.createElement('img');
    image.src = item.image;
    image.alt = '';

    const name = document.createElement('span');
    name.textContent = item.name;

    card.append(image, name);
    return card;
}

function rollCrate(items, winner) {
    const rollContainer = document.getElementById('crate-roll');
    const rollWindow = document.getElementById('crate-roll-window');
    const track = document.getElementById('crate-roll-track');
    const result = document.getElementById('crate-roll-result');
    const winnerIndex = 40;
    const reelItems = Array.from({ length: winnerIndex }, () => chooseItemByChance(items));

    reelItems.push(winner);
    reelItems.push(...Array.from({ length: 3 }, () => chooseItemByChance(items)));
    document.getElementById('crate-image').hidden = true;
    track.style.transform = 'translateX(0px)';
    track.replaceChildren(...reelItems.map(createRollCard));
    rollContainer.hidden = false;

    const winnerCard = track.children[winnerIndex];
    const targetX = rollWindow.clientWidth / 2 - winnerCard.offsetLeft - winnerCard.offsetWidth / 2;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animation = track.animate(
        [
            { transform: 'translateX(0px)' },
            { transform: `translateX(${targetX}px)` }
        ],
        {
            duration: reducedMotion ? 1500 : 8000,
            easing: 'cubic-bezier(0.08, 0.75, 0.12, 1)',
            fill: 'forwards'
        }
    );

    openCrateButton.disabled = true;
    openCrateButton.textContent = 'Rolling...';
    result.textContent = 'Rolling...';

    animation.onfinish = async () => {
        track.style.transform = `translateX(${targetX}px)`;
        animation.cancel();
        winnerCard.classList.add('crate-roll-card--winner');
        try {
            user.addItemToInventory(new Item(winner.name, winner.value, winner.image));
        } catch (error) {
            console.error('Could not save the crate item to inventory', error);
            result.textContent = `Roll complete, but ${winner.name} could not be saved to inventory.`;
            openCrateButton.textContent = 'Open crate';
            openCrateButton.disabled = false;
            return;
        }

        result.textContent = `You pulled: ${winner.name}`;
        if (!document.getElementById('inv-overlay').hidden) {
            try {
                const { updateInventoryDisplay } = await import('./inventory.js');
                updateInventoryDisplay(user);
            } catch (error) {
                console.error('Could not refresh the inventory display', error);
            }
        }

        openCrateButton.textContent = 'Open crate';
        openCrateButton.disabled = false;
    };
}

function playSound(sound) {
    const copy = sound.cloneNode();
    copy.play();
}