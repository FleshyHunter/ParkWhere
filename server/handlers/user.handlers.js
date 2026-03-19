const User = require('../models/user.models');
const bcrypt = require('bcrypt');

const getAllUsersHandler = async (req, res) => {
    try {
        const users = await User.find();
        res.json(users);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

const createUserHandler = async (req, res) => {
    const { name, email, password } = req.body;
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = new User({ name, email, password: hashedPassword });

    try {
        const newUser = await user.save();
        res.status(201).json(newUser);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
}

const getUserHandler = async (req, res) => {
    const userId = req.params.id;

    try {
        const user = await User.findById(userId);
        res.json(user);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

const updateUserHandler = async (req, res) => {
    const userId = req.params.id;

    try {
        const { name, email, password, role } = req.body;
        const updatedUser = await User.findByIdAndUpdate(userId,
            {
                name: name,
                email: email,
                password: password,
                role: role
            },
            {
                new: true, // return updated doc, by default mongoose returns old doc
                runValidators: true, // runs validators, by default mongoose does not run validators
            }
        );
        res.json(updatedUser);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

const deleteUserHandler = async (req, res) => {
    const userId = req.params.id;

    try {
        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        await user.deleteOne();

        res.json({ message: "User deleted" });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
}

module.exports = { getAllUsersHandler, createUserHandler, getUserHandler, updateUserHandler, deleteUserHandler };